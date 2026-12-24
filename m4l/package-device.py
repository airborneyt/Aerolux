"""Package the editable Max patcher source as the Max for Live .amxd device."""

from __future__ import annotations

import json
import struct
from pathlib import Path
from urllib.parse import quote


ROOT = Path(__file__).resolve().parent
SOURCE = ROOT / "AeroFlux.maxpat"
DEVICE = ROOT / "AeroFlux.amxd"

# Aerolux dark palette
BG = [0.0471, 0.0588, 0.1098, 1.0]             # #0c0f1c
CARD = [0.0995, 0.1106, 0.1588, 1.0]           # #191c28
BORDER = [1.0, 1.0, 1.0, 0.08]
LABEL = [0.66, 0.64, 0.60, 1.0]                # secondary label
SECONDARY = [0.72, 0.70, 0.67, 1.0]            # helper / status copy
CONTROL_BG = [0.1281, 0.1388, 0.1855, 1.0]     # #21232f
CONTROL_TEXT = [0.78, 0.76, 0.72, 1.0]         # off-state button text
ACCENT = [0.9496, 0.7278, 0.2104, 1.0]         # #f2ba36
ACCENT_TEXT = [1.0, 0.855, 0.522, 1.0]         # #ffda85
ACCENT_SUBTLE = [0.243, 0.206, 0.13, 1.0]      # warm active surface
DANGER = [0.949, 0.392, 0.392, 1.0]            # #f26464
DANGER_SUBTLE = [0.12, 0.108, 0.14, 1.0]
SUCCESS = [0.306, 0.796, 0.443, 1.0]           # #4ecb71
SUCCESS_SUBTLE = [0.062, 0.19, 0.123, 1.0]

UI_IDS = {f"obj-{index}" for index in range(21, 61)}


def get_box(patcher: dict, object_id: str) -> dict:
    return next(item["box"] for item in patcher["boxes"] if item["box"]["id"] == object_id)


def add_box(patcher: dict, object_id: str, text: str, rect: list[float], outlets: int = 1) -> None:
    patcher["boxes"].append({"box": {
        "id": object_id,
        "maxclass": "newobj",
        "numinlets": 1,
        "numoutlets": outlets,
        "outlettype": [""] * outlets,
        "patching_rect": rect,
        "text": text,
    }})


def connect(patcher: dict, source: str, source_outlet: int, destination: str, destination_inlet: int = 0) -> None:
    patcher["lines"].append({"patchline": {
        "source": [source, source_outlet],
        "destination": [destination, destination_inlet],
    }})


def panel_box(object_id: str, rect: list[float], colors: dict, **extra) -> dict:
    box = {
        "id": object_id,
        "maxclass": "panel",
        "numinlets": 1,
        "numoutlets": 0,
        "patching_rect": rect,
        "presentation": 1,
        "presentation_rect": rect,
        "mode": 0,
        "background": 1,
        "bgcolor": colors["bgcolor"],
        **extra,
    }
    return box


def comment_box(object_id: str, text: str, rect: list[float], **extra) -> dict:
    return {
        "id": object_id,
        "maxclass": "comment",
        "numinlets": 1,
        "numoutlets": 0,
        "text": text,
        "patching_rect": rect,
        "presentation": 1,
        "presentation_rect": rect,
        "fontname": "Epilogue",
        **extra,
    }


def live_text_params(longname: str, shortname: str, labels: list[str]) -> dict:
    """Live UI objects must be parameter-enabled to respond inside a device."""
    return {
        "parameter_enable": 1,
        "varname": longname,
        "saved_attribute_attributes": {
            "valueof": {
                "parameter_longname": longname,
                "parameter_shortname": shortname,
                "parameter_type": 2,
                "parameter_mmin": 0.0,
                "parameter_mmax": 1.0,
                "parameter_enum": labels,
                "parameter_invisible": 2,
                "parameter_linknames": 1,
                "parameter_order": 0,
            },
        },
    }


def toggle_box(object_id: str, text: str, texton: str, rect: list[float],
               annotation: str, longname: str, shortname: str) -> dict:
    return {
        "id": object_id,
        "maxclass": "live.text",
        "numinlets": 1,
        "numoutlets": 2,
        "outlettype": ["", ""],
        "text": text,
        "texton": texton,
        "mode": 1,
        "rounded": 6.0,
        "annotation": annotation,
        "patching_rect": rect,
        "presentation": 1,
        "presentation_rect": rect,
        "activebgcolor": CONTROL_BG,
        "activebgoncolor": ACCENT_SUBTLE,
        "activetextcolor": CONTROL_TEXT,
        "activetextoncolor": ACCENT_TEXT,
        "bgcolor": CONTROL_BG,
        "bgoncolor": ACCENT_SUBTLE,
        "textcolor": ACCENT_TEXT,
        "textoffcolor": CONTROL_TEXT,
        "bordercolor": BORDER,
        **live_text_params(longname, shortname, ["off", "on"]),
    }


def build_patcher() -> dict:
    patcher = json.loads(SOURCE.read_text())["patcher"]

    patcher.update({
        "default_fontsize": 9.0,
        "default_fontname": "Epilogue",
        "integercoordinates": 1,
        "openrect": [0.0, 0.0, 370.0, 172.0],
        "openrectmode": 1,
        "openinpresentation": 1,
        "devicewidth": 370.0,
    })
    patcher.pop("presentation", None)

    # device load initializes the JS engine; the button imports the selected clip
    get_box(patcher, "obj-13")["text"] = "onDeviceReady"
    get_box(patcher, "obj-15")["text"] = "linkSelected"

    patcher["boxes"] = [item for item in patcher["boxes"]
                        if item["box"]["id"] != "obj-20" and item["box"]["id"] not in UI_IDS]
    patcher["lines"] = [item for item in patcher["lines"]
                        if item["patchline"]["source"][0] not in UI_IDS
                        and item["patchline"]["destination"][0] not in UI_IDS
                        and item["patchline"]["source"][0] != "obj-20"
                        # node.script outlet 1 is stdout/status text, not UI data.
                        and not (item["patchline"]["source"][0] == "obj-6"
                                 and item["patchline"]["source"][1] == 1)]

    # header wordmark
    logo_index = next(index for index, item in enumerate(patcher["boxes"])
                      if item["box"]["id"] == "obj-16")
    patcher["boxes"][logo_index] = {"box": {
        "id": "obj-16",
        "maxclass": "fpic",
        "numinlets": 1,
        "numoutlets": 1,
        "outlettype": ["jit_matrix"],
        "pic": "aeroflux.svg",
        "autofit": 1,
        "forceaspect": 1,
        "patching_rect": [8.0, 9.0, 176.0, 20.75],
        "presentation": 1,
        "presentation_rect": [8.0, 9.0, 176.0, 20.75],
    }}

    # primary import action
    import_button = get_box(patcher, "obj-14")
    import_button.clear()
    import_button.update({
        "id": "obj-14",
        "maxclass": "live.text",
        "numinlets": 1,
        "numoutlets": 2,
        "outlettype": ["", ""],
        "text": "Import Selected MIDI Clip",
        "texton": "Import Selected MIDI Clip",
        "mode": 0,
        "rounded": 6.0,
        "annotation": "Import the selected MIDI clip into Aerolux.",
        "patching_rect": [197.0, 45.0, 157.0, 22.0],
        "presentation": 1,
        "presentation_rect": [197.0, 45.0, 157.0, 22.0],
        "activebgcolor": ACCENT,
        "activebgoncolor": ACCENT,
        "activetextcolor": BG,
        "activetextoncolor": BG,
        "bgcolor": ACCENT,
        "bgoncolor": ACCENT,
        "textcolor": BG,
        "textoffcolor": BG,
        "bordercolor": [0.0, 0.0, 0.0, 0.0],
        **live_text_params("aeroluxImportClip", "Import Clip", ["Import", "Import"]),
    })

    initial_session = {
        "schemaVersion": 1,
        "project": {"aeroluxSessionID": "session-new", "createdAt": "", "lastProtocolVersion": 1},
        "settings": {"trackMode": "automatic", "transportSync": True, "transportFromLive": True, "transportToLive": True, "previewFollow": True},
        "tracks": {}, "clips": {}, "effects": {},
    }
    get_box(patcher, "obj-8")["restore"] = [quote(json.dumps(initial_session, separators=(",", ":")), safe="")]
    get_box(patcher, "obj-8").setdefault("saved_object_attributes", {})["parameter_enable"] = 0
    storage_attrs = get_box(patcher, "obj-18").setdefault("saved_object_attributes", {})
    storage_attrs["parameter_enable"] = 1
    storage_attrs["savemode"] = 0
    get_box(patcher, "obj-18")["saved_attribute_attributes"] = {"valueof": {
        "parameter_invisible": 1,
        "parameter_longname": "Aerolux Session State",
        "parameter_shortname": "Session",
        "parameter_type": 3,
    }}

    # only the pattrstorage-backed session state stores live set data
    patcher["parameters"] = {
        "obj-18": ["Aerolux Session State", "Session", 0],
        "obj-14": ["aeroluxImportClip", "Import Clip", 0],
        "obj-26": ["aeroluxConnectionStatus", "Connection", 0],
        "obj-31": ["aeroluxTransportSync", "Transport Sync", 0],
        "obj-34": ["aeroluxPreviewFollow", "Preview Follow", 0],
        "obj-37": ["aeroluxTransportFromLive", "Live to Aerolux", 0],
        "obj-38": ["aeroluxTransportToLive", "Aerolux to Live", 0],
        "parameterbanks": {
            "0": {
                "index": 0,
                "name": "",
                "parameters": ["-", "-", "-", "-", "-", "-", "-", "-"],
                "buttons": ["-", "-", "-", "-", "-", "-", "-", "-"],
            },
        },
        "inherited_shortname": 1,
    }

    # pattrstorage state is copied into the JS session on device load. session
    # changes travel back through the same pattr object so Live saves them
    add_box(patcher, "obj-21", "route session", [760.0, 460.0, 92.0, 20.0], outlets=2)
    add_box(patcher, "obj-22", "prepend set", [860.0, 460.0, 82.0, 20.0])
    add_box(patcher, "obj-23", "prepend restore_session", [760.0, 500.0, 154.0, 20.0])
    connect(patcher, "obj-11", 1, "obj-21")
    connect(patcher, "obj-21", 0, "obj-22")
    connect(patcher, "obj-22", 0, "obj-8")
    connect(patcher, "obj-8", 0, "obj-23")
    connect(patcher, "obj-23", 0, "obj-11", 1)

    # reflect connection and operation status in the presentation controls
    add_box(patcher, "obj-24", "route connection-status link-status track-mode transport-sync preview-follow transport-from-live transport-to-live", [760.0, 540.0, 610.0, 20.0], outlets=8)
    connect(patcher, "obj-11", 1, "obj-24")

    # track assignment menu. the left outlet carries the numeric index expected
    # by live-side.js trackMode(); 'set' restores the displayed choice without output
    patcher["boxes"].append({"box": {
        "id": "obj-28",
        "maxclass": "umenu",
        "items": ["Automatic managed track", ",", "Use selected MIDI track", ",", "Ask each time (select track)"],
        "numinlets": 1,
        "numoutlets": 3,
        "outlettype": ["int", "", ""],
        "parameter_enable": 0,
        "fontname": "Epilogue",
        "fontsize": 9.0,
        "bgcolor": CONTROL_BG,
        "textcolor": CONTROL_TEXT,
        "patching_rect": [16.0, 61.0, 157.0, 23.0],
        "presentation": 1,
        "presentation_rect": [16.0, 61.0, 157.0, 23.0],
    }})
    add_box(patcher, "obj-29", "prepend trackMode", [960.0, 636.0, 126.0, 20.0])
    add_box(patcher, "obj-30", "prepend set", [1088.0, 636.0, 82.0, 20.0])
    connect(patcher, "obj-28", 0, "obj-29")
    connect(patcher, "obj-29", 0, "obj-11", 1)
    connect(patcher, "obj-24", 2, "obj-30")
    connect(patcher, "obj-30", 0, "obj-28")

    # status pill is display-only: mode 1 lets 'set 0/1' update its visual state
    patcher["boxes"].append({"box": {
        "id": "obj-26",
        "maxclass": "live.text",
        "numinlets": 1,
        "numoutlets": 2,
        "outlettype": ["", ""],
        "text": "Disconnected",
        "texton": "Connected",
        "mode": 1,
        "rounded": 6.0,
        "annotation": "Aerolux bridge connection status.",
        "patching_rect": [248.0, 8.0, 114.0, 22.0],
        "presentation": 1,
        "presentation_rect": [248.0, 8.0, 114.0, 22.0],
        "activebgcolor": DANGER_SUBTLE,
        "activebgoncolor": SUCCESS_SUBTLE,
        "activetextcolor": DANGER,
        "activetextoncolor": SUCCESS,
        "bgcolor": DANGER_SUBTLE,
        "bgoncolor": SUCCESS_SUBTLE,
        "textcolor": SUCCESS,
        "textoffcolor": DANGER,
        "bordercolor": BORDER,
        **live_text_params("aeroluxConnectionStatus", "Connection", ["Disconnected", "Connected"]),
    }})
    add_box(patcher, "obj-51", "prepend set", [760.0, 580.0, 82.0, 20.0])
    connect(patcher, "obj-24", 0, "obj-51")
    connect(patcher, "obj-51", 0, "obj-26")

    # transport and preview toggles. mode 1 makes each control a real toggle;
    # secondary 'set' messages keep the UI in sync without triggering output
    patcher["boxes"].append({"box": toggle_box(
        "obj-31", "Transport Sync: Off", "Transport Sync: On",
        [16.0, 117.0, 166.0, 21.0],
        "Gate all transport synchronization between Live and Aerolux.",
        "aeroluxTransportSync", "Transport Sync",
    )})
    add_box(patcher, "obj-32", "prepend transportSync", [960.0, 672.0, 160.0, 20.0])
    add_box(patcher, "obj-33", "prepend set", [1124.0, 672.0, 82.0, 20.0])
    connect(patcher, "obj-31", 0, "obj-32")
    connect(patcher, "obj-32", 0, "obj-11", 1)
    connect(patcher, "obj-24", 3, "obj-33")
    connect(patcher, "obj-33", 0, "obj-31")

    patcher["boxes"].append({"box": toggle_box(
        "obj-34", "Preview Follow: Off", "Preview Follow: On",
        [188.0, 117.0, 166.0, 21.0],
        "Follow linked-effect previews with the transport clock.",
        "aeroluxPreviewFollow", "Preview Follow",
    )})
    add_box(patcher, "obj-35", "prepend previewFollow", [960.0, 704.0, 160.0, 20.0])
    add_box(patcher, "obj-36", "prepend set", [1124.0, 704.0, 82.0, 20.0])
    connect(patcher, "obj-34", 0, "obj-35")
    connect(patcher, "obj-35", 0, "obj-11", 1)
    connect(patcher, "obj-24", 4, "obj-36")
    connect(patcher, "obj-36", 0, "obj-34")

    patcher["boxes"].append({"box": toggle_box(
        "obj-37", "Live → Aerolux: Off", "Live → Aerolux: On",
        [16.0, 141.0, 166.0, 21.0],
        "Let Live transport changes drive Aerolux.",
        "aeroluxTransportFromLive", "Live to Aerolux",
    )})
    patcher["boxes"].append({"box": toggle_box(
        "obj-38", "Aerolux → Live: Off", "Aerolux → Live: On",
        [188.0, 141.0, 166.0, 21.0],
        "Let Aerolux transport changes drive Live.",
        "aeroluxTransportToLive", "Aerolux to Live",
    )})
    add_box(patcher, "obj-39", "prepend transportFromLive", [960.0, 736.0, 190.0, 20.0])
    add_box(patcher, "obj-40", "prepend transportToLive", [960.0, 768.0, 190.0, 20.0])
    add_box(patcher, "obj-41", "prepend set", [1160.0, 736.0, 82.0, 20.0])
    add_box(patcher, "obj-42", "prepend set", [1160.0, 768.0, 82.0, 20.0])
    connect(patcher, "obj-37", 0, "obj-39")
    connect(patcher, "obj-39", 0, "obj-11", 1)
    connect(patcher, "obj-38", 0, "obj-40")
    connect(patcher, "obj-40", 0, "obj-11", 1)
    connect(patcher, "obj-24", 5, "obj-41")
    connect(patcher, "obj-41", 0, "obj-37")
    connect(patcher, "obj-24", 6, "obj-42")
    connect(patcher, "obj-42", 0, "obj-38")

    # section labels and import feedback.
    patcher["boxes"].append({"box": comment_box(
        "obj-27", "TRACK ASSIGNMENT", [16.0, 44.0, 157.0, 13.0],
        fontsize=9.0, fontface=1, textcolor=LABEL,
    )})
    patcher["boxes"].append({"box": comment_box(
        "obj-44", "TRANSPORT & PREVIEW", [16.0, 102.0, 338.0, 13.0],
        fontsize=9.0, fontface=1, textcolor=LABEL,
    )})
    patcher["boxes"].append({"box": comment_box(
        "obj-45", "No clip selected.", [197.0, 71.0, 157.0, 14.0],
        fontsize=9.0, textcolor=SECONDARY, textjustification=1,
    )})
    add_box(patcher, "obj-46", "prepend set", [960.0, 848.0, 82.0, 20.0])
    connect(patcher, "obj-24", 1, "obj-46")
    connect(patcher, "obj-46", 0, "obj-45")

    # node.script does not start its JS until it receives "script start".
    # trigger that on device load so the network half auto-starts
    add_box(patcher, "obj-48", "loadbang", [760.0, 880.0, 72.0, 20.0])
    connect(patcher, "obj-48", 0, "obj-7", 0)

    # cards sit on the background layer; boxes earlier in the list are in front
    patcher["boxes"].append({"box": panel_box(
        "obj-47", [8.0, 38.0, 173.0, 54.0],
        {"bgcolor": CARD}, border=1, bordercolor=BORDER, rounded=8,
    )})
    patcher["boxes"].append({"box": panel_box(
        "obj-49", [189.0, 38.0, 173.0, 54.0],
        {"bgcolor": CARD}, border=1, bordercolor=BORDER, rounded=8,
    )})
    patcher["boxes"].append({"box": panel_box(
        "obj-43", [8.0, 98.0, 354.0, 68.0],
        {"bgcolor": CARD}, border=1, bordercolor=BORDER, rounded=8,
    )})
    # device background panel goes last so it sits behind every other box
    patcher["boxes"].append({"box": panel_box(
        "obj-50", [0.0, 0.0, 370.0, 172.0],
        {"bgcolor": BG}, rounded=0,
    )})

    return {"patcher": patcher}


def main() -> None:
    patcher = build_patcher()
    source_text = json.dumps(patcher, indent=4) + "\n"
    SOURCE.write_text(source_text)
    payload = source_text.encode("utf-8") + b"\0"
    amxd = (
        b"ampf" + struct.pack("<I", 4) + b"mmmmmeta" + struct.pack("<I", 4)
        + struct.pack("<I", 1) + b"ptch" + struct.pack("<I", len(payload)) + payload
    )
    DEVICE.write_bytes(amxd)


if __name__ == "__main__":
    main()
