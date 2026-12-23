//! src-tauri/src/ambience/output.rs
//! device output service

use super::arbiter::{Arbiter, ClaimOutcome, Lease};
use super::frame::Frame;
use super::stage::DeviceView;
use super::sysex::{self, PadColour};
use crate::launchpad::DeviceProfile;
use std::collections::HashMap;
use std::sync::mpsc::{self, RecvTimeoutError};
use std::sync::{Arc, Condvar, Mutex, MutexGuard};
use std::thread::{self, JoinHandle};
use std::time::{Duration, Instant};

/// where encoded SysEx messages go
/// must be `send` because it lives on a worker
pub trait FrameSink: Send + 'static {
    fn send(&mut self, message: &[u8]) -> Result<(), String>;
}

/// backoff applied after a failed send
const FAILURE_BACKOFF: Duration = Duration::from_millis(100);

#[derive(Clone, Debug)]
pub struct Envelope {
    pub generation: u64,
    pub seq: u64,
    pub pads: Vec<PadColour>,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Health {
    Idle,
    Ok,
    Failing {
        consecutive: u32,
    },
    Stalled,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum SubmitOutcome {
    Accepted,
    Superseded,
    RejectedStale,
    Stopped,
    BadFrame,
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct WorkerStats {
    pub frames_sent: u64,
    pub frames_superseded: u64,
    pub send_errors: u64,
}

struct State {
    generation: u64,
    slot: Option<Envelope>,
    last_seq: u64,
    stop: bool,
    ready_at: Option<Instant>,
    in_flight_since: Option<Instant>,
    busy: bool,
    health: Health,
    stats: WorkerStats,
}

struct Shared {
    state: Mutex<State>,
    cv: Condvar,
}

fn lock(shared: &Shared) -> MutexGuard<'_, State> {
    shared.state.lock().unwrap_or_else(|e| e.into_inner())
}

pub struct DeviceWorker {
    shared: Arc<Shared>,
    done_rx: mpsc::Receiver<()>,
    join: Option<JoinHandle<()>>,
}

impl DeviceWorker {
    pub fn spawn(
        device: &str,
        generation: u64,
        mut sink: Box<dyn FrameSink>,
        min_interval: Duration,
        profile: DeviceProfile,
    ) -> Self {
        let shared = Arc::new(Shared {
            state: Mutex::new(State {
                generation,
                slot: None,
                last_seq: 0,
                stop: false,
                ready_at: None,
                in_flight_since: None,
                busy: false,
                health: Health::Idle,
                stats: WorkerStats::default(),
            }),
            cv: Condvar::new(),
        });
        let (done_tx, done_rx) = mpsc::channel();
        let worker_shared = Arc::clone(&shared);
        let join = thread::Builder::new()
            .name(format!("ambience-out-{device}"))
            .spawn(move || {
                run(&worker_shared, sink.as_mut(), min_interval, &profile);
                let _ = done_tx.send(());
            })
            .expect("spawn ambience output worker");

        Self {
            shared,
            done_rx,
            join: Some(join),
        }
    }

    /// offers a frame
    pub fn submit(&self, env: Envelope) -> SubmitOutcome {
        let mut st = lock(&self.shared);
        if st.stop {
            return SubmitOutcome::Stopped;
        }
        if env.generation != st.generation || env.seq <= st.last_seq {
            return SubmitOutcome::RejectedStale;
        }
        st.last_seq = env.seq;
        let superseded = st.slot.is_some();
        if superseded {
            st.stats.frames_superseded += 1;
        }
        st.slot = Some(env);
        drop(st);
        self.shared.cv.notify_all();
        if superseded {
            SubmitOutcome::Superseded
        } else {
            SubmitOutcome::Accepted
        }
    }

    /// moves the worker to a new ownership generation
    /// drops any pending frame from the previous generation and resets the diff baseline on the next send
    pub fn set_generation(&self, generation: u64) {
        let mut st = lock(&self.shared);
        if st.generation != generation {
            st.generation = generation;
            if st.slot.take().is_some() {
                st.stats.frames_superseded += 1;
            }
        }
        drop(st);
        self.shared.cv.notify_all();
    }

    /// waits until the slot is empty and no send is executing
    pub fn drain(&self, timeout: Duration) -> bool {
        let deadline = Instant::now() + timeout;
        let mut st = lock(&self.shared);
        loop {
            if st.slot.is_none() && !st.busy {
                return true;
            }
            let now = Instant::now();
            if now >= deadline {
                return false;
            }
            st = self
                .shared
                .cv
                .wait_timeout(st, deadline - now)
                .unwrap_or_else(|e| e.into_inner())
                .0;
        }
    }

    /// current health. reports `Stalled` when a send has run past `stall_timeout`
    pub fn health(&self, now: Instant, stall_timeout: Duration) -> Health {
        let st = lock(&self.shared);
        if let Some(since) = st.in_flight_since {
            if now.duration_since(since) > stall_timeout {
                return Health::Stalled;
            }
        }
        st.health
    }

    /// stops the worker
    pub fn shutdown(mut self, wait: Duration) -> bool {
        {
            let mut st = lock(&self.shared);
            st.stop = true;
            st.slot = None;
        }
        self.shared.cv.notify_all();
        match self.done_rx.recv_timeout(wait) {
            Ok(()) | Err(RecvTimeoutError::Disconnected) => {
                if let Some(j) = self.join.take() {
                    let _ = j.join();
                }
                true
            }
            Err(RecvTimeoutError::Timeout) => false,
        }
    }
}

impl Drop for DeviceWorker {
    fn drop(&mut self) {
        {
            let mut st = lock(&self.shared);
            st.stop = true;
            st.slot = None;
        }
        self.shared.cv.notify_all();
    }
}

fn finish_job(shared: &Shared) {
    lock(shared).busy = false;
    shared.cv.notify_all();
}

fn encode_pads(profile: &DeviceProfile, pads: &[PadColour]) -> Vec<Vec<u8>> {
    let updates: Vec<crate::launchpad::LedUpdate> = pads
        .iter()
        .map(|p| crate::launchpad::LedUpdate::new(p.pad, crate::launchpad::Rgb6::from_array(p.rgb)))
        .collect();
    profile.encode(&updates)
}

/// the worker loop
fn run(shared: &Shared, sink: &mut dyn FrameSink, min_interval: Duration, profile: &DeviceProfile) {
    let mut epoch: Option<u64> = None;
    let mut last_sent: HashMap<u8, [u8; 3]> = HashMap::new();

    loop {
        // 1. wait for a due envelope or for stop
        let env = {
            let mut st = lock(shared);
            loop {
                if st.stop {
                    return;
                }
                let now = Instant::now();
                let ready_at = st.ready_at;
                let has_slot = st.slot.is_some();
                let due = ready_at.map_or(true, |r| now >= r);
                if due && has_slot {
                    st.busy = true;
                    break st.slot.take().expect("slot checked above");
                }
                // if not due yet: sleep until the rate limit lifts, otherwise wait for a submit or stop
                let wait_for = match ready_at {
                    Some(r) if has_slot && r > now => Some(r - now),
                    _ => None,
                };
                st = match wait_for {
                    Some(d) => {
                        shared
                            .cv
                            .wait_timeout(st, d)
                            .unwrap_or_else(|e| e.into_inner())
                            .0
                    }
                    None => shared.cv.wait(st).unwrap_or_else(|e| e.into_inner()),
                };
            }
        };

        // 2. drop envelopes from a generation that has since been superseded
        if env.generation != lock(shared).generation {
            finish_job(shared);
            continue;
        }

        // 3. a new generation means a new device-side baseline, so forget ours
        if epoch != Some(env.generation) {
            last_sent.clear();
            epoch = Some(env.generation);
        }

        // 4. send only what changed
        let changed = sysex::diff(&mut last_sent, &env.pads);
        if changed.is_empty() {
            finish_job(shared);
            continue;
        }
        let messages = encode_pads(profile, &changed);

        lock(shared).in_flight_since = Some(Instant::now());
        let mut result = Ok(());
        for m in &messages {
            if let Err(e) = sink.send(m) {
                result = Err(e);
                break;
            }
        }

        // 5. record the outcome and set the rate limit
        let mut st = lock(shared);
        st.in_flight_since = None;
        st.busy = false;
        match result {
            Ok(()) => {
                st.stats.frames_sent += 1;
                st.health = Health::Ok;
                st.ready_at = Some(Instant::now() + min_interval);
            }
            Err(_) => {
                st.stats.send_errors += 1;
                let consecutive = match st.health {
                    Health::Failing { consecutive } => consecutive + 1,
                    _ => 1,
                };
                st.health = Health::Failing { consecutive };
                // the device's state is now unknown. force a full resend next time
                last_sent.clear();
                st.ready_at = Some(Instant::now() + min_interval.max(FAILURE_BACKOFF));
            }
        }
        drop(st);
        shared.cv.notify_all();
    }
}

/// owns the arbiter and one worker per device
#[derive(Default)]
pub struct OutputHub {
    arbiter: Arbiter,
    workers: HashMap<String, DeviceWorker>,
    seq: HashMap<String, u64>,
}

impl OutputHub {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn attach_device_with_profile(
        &mut self,
        device: &str,
        sink: Box<dyn FrameSink>,
        min_interval: Duration,
        profile: DeviceProfile,
    ) -> Result<(), String> {
        if self.workers.contains_key(device) {
            return Err(format!("{device} is already attached"));
        }
        self.arbiter.register_device(device);
        let generation = self.arbiter.generation_of(device);
        self.workers.insert(
            device.to_string(),
            DeviceWorker::spawn(device, generation, sink, min_interval, profile),
        );
        Ok(())
    }

    /// removes a device
    pub fn detach_device(&mut self, device: &str, wait: Duration) -> Option<bool> {
        self.arbiter.remove_device(device);
        self.seq.remove(device);
        self.workers.remove(device).map(|w| w.shutdown(wait))
    }

    pub fn attached_devices(&self) -> Vec<String> {
        let mut v: Vec<String> = self.workers.keys().cloned().collect();
        v.sort();
        v
    }

    pub fn owner_of(&self, device: &str) -> Option<&str> {
        self.arbiter.owner_of(device)
    }

    pub fn claim(&mut self, device: &str, owner: &str) -> Result<Lease, String> {
        match self.arbiter.claim(device, owner) {
            ClaimOutcome::Granted(l) => {
                self.sync_generation(device);
                Ok(l)
            }
            ClaimOutcome::AlreadyOwned(l) => Ok(l),
            ClaimOutcome::Conflict { current } => Err(format!(
                "{device} is owned by {current}; hand over explicitly"
            )),
            ClaimOutcome::UnknownDevice => Err(format!("unknown device {device}")),
        }
    }

    pub fn handover(&mut self, device: &str, from: &str, to: &str) -> Result<Lease, String> {
        let lease = self.arbiter.handover(device, from, to)?;
        self.sync_generation(device);
        Ok(lease)
    }

    pub fn release(&mut self, device: &str, owner: &str) -> Result<(), String> {
        if self.arbiter.release(device, owner) {
            self.sync_generation(device);
            Ok(())
        } else {
            Err(format!("{owner} does not own {device}"))
        }
    }

    fn sync_generation(&self, device: &str) {
        if let Some(w) = self.workers.get(device) {
            w.set_generation(self.arbiter.generation_of(device));
        }
    }

    /// submits the part of a canvas frame seen by a placed/rotated device
    pub fn submit_view(
        &mut self,
        lease: &Lease,
        frame: &Frame,
        view: &DeviceView,
    ) -> SubmitOutcome {
        if !self.arbiter.is_current(lease) {
            return SubmitOutcome::RejectedStale;
        }
        let pads = sysex::sample_frame_view(frame, view);
        self.enqueue(lease, pads)
    }

    fn enqueue(&mut self, lease: &Lease, pads: Vec<PadColour>) -> SubmitOutcome {
        if pads.is_empty() {
            return SubmitOutcome::BadFrame;
        }
        let seq = {
            let s = self.seq.entry(lease.device.clone()).or_insert(0);
            *s += 1;
            *s
        };
        match self.workers.get(&lease.device) {
            Some(worker) => worker.submit(Envelope {
                generation: lease.generation,
                seq,
                pads,
            }),
            None => SubmitOutcome::RejectedStale,
        }
    }

    /// waits for a device's writer to flush its pending frame
    pub fn drain(&self, device: &str, timeout: Duration) -> bool {
        self.workers.get(device).map_or(true, |w| w.drain(timeout))
    }

    pub fn health(&self, device: &str, now: Instant, stall_timeout: Duration) -> Option<Health> {
        self.workers
            .get(device)
            .map(|w| w.health(now, stall_timeout))
    }
}
