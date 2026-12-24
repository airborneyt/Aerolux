{
    "patcher": {
        "fileversion": 1,
        "appversion": {
            "major": 9,
            "minor": 1,
            "revision": 4,
            "architecture": "x64",
            "modernui": 1
        },
        "classnamespace": "box",
        "rect": [
            34.0,
            92.0,
            1580.0,
            1097.0
        ],
        "openrect": [
            0.0,
            0.0,
            370.0,
            172.0
        ],
        "openrectmode": 1,
        "default_fontsize": 9.0,
        "default_fontname": "Epilogue",
        "gridsize": [
            8.0,
            8.0
        ],
        "boxanimatetime": 500,
        "boxes": [
            {
                "box": {
                    "id": "obj-10",
                    "maxclass": "newobj",
                    "numinlets": 1,
                    "numoutlets": 0,
                    "patching_rect": [
                        25.0,
                        225.0,
                        31.0,
                        20.0
                    ],
                    "text": "print"
                }
            },
            {
                "box": {
                    "id": "obj-18",
                    "maxclass": "newobj",
                    "numinlets": 1,
                    "numoutlets": 1,
                    "outlettype": [
                        ""
                    ],
                    "patching_rect": [
                        20.0,
                        498.0,
                        67.0,
                        20.0
                    ],
                    "saved_object_attributes": {
                        "parameter_enable": 1,
                        "parameter_mappable": 0,
                        "savemode": 0
                    },
                    "text": "pattrstorage",
                    "varname": "u952001094",
                    "saved_attribute_attributes": {
                        "valueof": {
                            "parameter_invisible": 1,
                            "parameter_longname": "Aerolux Session State",
                            "parameter_shortname": "Session",
                            "parameter_type": 3
                        }
                    }
                }
            },
            {
                "box": {
                    "id": "obj-8",
                    "maxclass": "newobj",
                    "numinlets": 1,
                    "numoutlets": 3,
                    "outlettype": [
                        "",
                        "",
                        ""
                    ],
                    "patching_rect": [
                        20.0,
                        460.0,
                        112.0,
                        20.0
                    ],
                    "restore": [
                        "%7B%22schemaVersion%22%3A1%2C%22project%22%3A%7B%22aeroluxSessionID%22%3A%22session-new%22%2C%22createdAt%22%3A%22%22%2C%22lastProtocolVersion%22%3A1%7D%2C%22settings%22%3A%7B%22trackMode%22%3A%22automatic%22%2C%22transportSync%22%3Atrue%2C%22transportFromLive%22%3Atrue%2C%22transportToLive%22%3Atrue%2C%22previewFollow%22%3Atrue%7D%2C%22tracks%22%3A%7B%7D%2C%22clips%22%3A%7B%7D%2C%22effects%22%3A%7B%7D%7D"
                    ],
                    "saved_attribute_attributes": {
                        "valueof": {
                            "parameter_invisible": 1,
                            "parameter_longname": "aerolux_session",
                            "parameter_modmode": 0,
                            "parameter_shortname": "aerolux_session",
                            "parameter_type": 3
                        }
                    },
                    "saved_object_attributes": {
                        "parameter_enable": 0,
                        "parameter_mappable": 0
                    },
                    "text": "pattr aerolux_session",
                    "varname": "aerolux_session"
                }
            },
            {
                "box": {
                    "id": "obj-7",
                    "maxclass": "message",
                    "numinlets": 2,
                    "numoutlets": 1,
                    "outlettype": [
                        ""
                    ],
                    "patching_rect": [
                        25.0,
                        8.0,
                        60.0,
                        20.0
                    ],
                    "text": "script start"
                }
            },
            {
                "box": {
                    "id": "obj-16",
                    "maxclass": "fpic",
                    "numinlets": 1,
                    "numoutlets": 1,
                    "outlettype": [
                        "jit_matrix"
                    ],
                    "pic": "aeroflux.svg",
                    "autofit": 1,
                    "forceaspect": 1,
                    "patching_rect": [
                        8.0,
                        9.0,
                        176.0,
                        20.75
                    ],
                    "presentation": 1,
                    "presentation_rect": [
                        8.0,
                        9.0,
                        176.0,
                        20.75
                    ]
                }
            },
            {
                "box": {
                    "id": "obj-15",
                    "maxclass": "message",
                    "numinlets": 2,
                    "numoutlets": 1,
                    "outlettype": [
                        ""
                    ],
                    "patching_rect": [
                        173.0,
                        44.0,
                        83.0,
                        20.0
                    ],
                    "text": "linkSelected",
                    "varname": "linkSelected"
                }
            },
            {
                "box": {
                    "id": "obj-14",
                    "maxclass": "live.text",
                    "numinlets": 1,
                    "numoutlets": 2,
                    "outlettype": [
                        "",
                        ""
                    ],
                    "text": "Import Selected MIDI Clip",
                    "texton": "Import Selected MIDI Clip",
                    "mode": 0,
                    "rounded": 6.0,
                    "annotation": "Import the selected MIDI clip into Aerolux.",
                    "patching_rect": [
                        197.0,
                        45.0,
                        157.0,
                        22.0
                    ],
                    "presentation": 1,
                    "presentation_rect": [
                        197.0,
                        45.0,
                        157.0,
                        22.0
                    ],
                    "activebgcolor": [
                        0.9496,
                        0.7278,
                        0.2104,
                        1.0
                    ],
                    "activebgoncolor": [
                        0.9496,
                        0.7278,
                        0.2104,
                        1.0
                    ],
                    "activetextcolor": [
                        0.0471,
                        0.0588,
                        0.1098,
                        1.0
                    ],
                    "activetextoncolor": [
                        0.0471,
                        0.0588,
                        0.1098,
                        1.0
                    ],
                    "bgcolor": [
                        0.9496,
                        0.7278,
                        0.2104,
                        1.0
                    ],
                    "bgoncolor": [
                        0.9496,
                        0.7278,
                        0.2104,
                        1.0
                    ],
                    "textcolor": [
                        0.0471,
                        0.0588,
                        0.1098,
                        1.0
                    ],
                    "textoffcolor": [
                        0.0471,
                        0.0588,
                        0.1098,
                        1.0
                    ],
                    "bordercolor": [
                        0.0,
                        0.0,
                        0.0,
                        0.0
                    ],
                    "parameter_enable": 1,
                    "varname": "aeroluxImportClip",
                    "saved_attribute_attributes": {
                        "valueof": {
                            "parameter_longname": "aeroluxImportClip",
                            "parameter_shortname": "Import Clip",
                            "parameter_type": 2,
                            "parameter_mmin": 0.0,
                            "parameter_mmax": 1.0,
                            "parameter_enum": [
                                "Import",
                                "Import"
                            ],
                            "parameter_invisible": 2,
                            "parameter_linknames": 1,
                            "parameter_order": 0
                        }
                    }
                }
            },
            {
                "box": {
                    "id": "obj-13",
                    "maxclass": "message",
                    "numinlets": 2,
                    "numoutlets": 1,
                    "outlettype": [
                        ""
                    ],
                    "patching_rect": [
                        173.0,
                        117.0,
                        67.0,
                        20.0
                    ],
                    "text": "onDeviceReady",
                    "varname": "onDeviceReady"
                }
            },
            {
                "box": {
                    "id": "obj-12",
                    "maxclass": "newobj",
                    "numinlets": 1,
                    "numoutlets": 3,
                    "outlettype": [
                        "bang",
                        "int",
                        "int"
                    ],
                    "patching_rect": [
                        173.0,
                        77.0,
                        77.0,
                        20.0
                    ],
                    "text": "live.thisdevice"
                }
            },
            {
                "box": {
                    "filename": "live-side.js",
                    "id": "obj-11",
                    "maxclass": "newobj",
                    "numinlets": 2,
                    "numoutlets": 2,
                    "outlettype": [
                        "",
                        ""
                    ],
                    "patching_rect": [
                        25.0,
                        117.0,
                        90.0,
                        20.0
                    ],
                    "saved_object_attributes": {
                        "parameter_enable": 0
                    },
                    "text": "v8 live-side.js 2 2",
                    "textfile": {
                        "filename": "live-side.js",
                        "flags": 0,
                        "embed": 0,
                        "autowatch": 1
                    }
                }
            },
            {
                "box": {
                    "id": "obj-6",
                    "maxclass": "newobj",
                    "numinlets": 1,
                    "numoutlets": 2,
                    "outlettype": [
                        "",
                        ""
                    ],
                    "patching_rect": [
                        25.0,
                        44.0,
                        125.0,
                        20.0
                    ],
                    "saved_object_attributes": {
                        "autostart": 0,
                        "defer": 0,
                        "node_bin_path": "",
                        "npm_bin_path": "",
                        "watch": 0
                    },
                    "text": "node.script bridge-net.js",
                    "textfile": {
                        "filename": "bridge-net.js",
                        "flags": 0,
                        "embed": 0,
                        "autowatch": 1
                    }
                }
            },
            {
                "box": {
                    "id": "obj-5",
                    "maxclass": "live.comment",
                    "numinlets": 1,
                    "numoutlets": 0,
                    "patching_rect": [
                        41.0,
                        838.0,
                        58.0,
                        18.0
                    ],
                    "text": "MIDI to Live",
                    "textjustification": 0
                }
            },
            {
                "box": {
                    "id": "obj-4",
                    "maxclass": "live.comment",
                    "numinlets": 1,
                    "numoutlets": 0,
                    "patching_rect": [
                        32.0,
                        718.0,
                        69.0,
                        18.0
                    ],
                    "text": "MIDI from Live",
                    "textjustification": 0
                }
            },
            {
                "box": {
                    "id": "obj-3",
                    "maxclass": "live.comment",
                    "numinlets": 1,
                    "numoutlets": 0,
                    "patching_rect": [
                        62.0,
                        777.0,
                        122.0,
                        18.0
                    ],
                    "text": "Build your MIDI effect here",
                    "textjustification": 0
                }
            },
            {
                "box": {
                    "fontname": "Ableton Sans Medium Regular",
                    "fontsize": 11.0,
                    "hidden": 1,
                    "id": "obj-9",
                    "maxclass": "comment",
                    "numinlets": 1,
                    "numoutlets": 0,
                    "patching_rect": [
                        0.0,
                        170.0,
                        133.0,
                        20.0
                    ],
                    "text": "Device vertical limit"
                }
            },
            {
                "box": {
                    "fontname": "Arial Bold",
                    "fontsize": 10.0,
                    "id": "obj-2",
                    "maxclass": "newobj",
                    "numinlets": 1,
                    "numoutlets": 0,
                    "patching_rect": [
                        47.0,
                        816.0,
                        47.0,
                        20.0
                    ],
                    "text": "midiout"
                }
            },
            {
                "box": {
                    "fontname": "Arial Bold",
                    "fontsize": 10.0,
                    "id": "obj-1",
                    "maxclass": "newobj",
                    "numinlets": 1,
                    "numoutlets": 1,
                    "outlettype": [
                        "int"
                    ],
                    "patching_rect": [
                        47.0,
                        736.0,
                        40.0,
                        20.0
                    ],
                    "text": "midiin"
                }
            },
            {
                "box": {
                    "id": "obj-21",
                    "maxclass": "newobj",
                    "numinlets": 1,
                    "numoutlets": 2,
                    "outlettype": [
                        "",
                        ""
                    ],
                    "patching_rect": [
                        760.0,
                        460.0,
                        92.0,
                        20.0
                    ],
                    "text": "route session"
                }
            },
            {
                "box": {
                    "id": "obj-22",
                    "maxclass": "newobj",
                    "numinlets": 1,
                    "numoutlets": 1,
                    "outlettype": [
                        ""
                    ],
                    "patching_rect": [
                        860.0,
                        460.0,
                        82.0,
                        20.0
                    ],
                    "text": "prepend set"
                }
            },
            {
                "box": {
                    "id": "obj-23",
                    "maxclass": "newobj",
                    "numinlets": 1,
                    "numoutlets": 1,
                    "outlettype": [
                        ""
                    ],
                    "patching_rect": [
                        760.0,
                        500.0,
                        154.0,
                        20.0
                    ],
                    "text": "prepend restore_session"
                }
            },
            {
                "box": {
                    "id": "obj-24",
                    "maxclass": "newobj",
                    "numinlets": 1,
                    "numoutlets": 8,
                    "outlettype": [
                        "",
                        "",
                        "",
                        "",
                        "",
                        "",
                        "",
                        ""
                    ],
                    "patching_rect": [
                        760.0,
                        540.0,
                        610.0,
                        20.0
                    ],
                    "text": "route connection-status link-status track-mode transport-sync preview-follow transport-from-live transport-to-live"
                }
            },
            {
                "box": {
                    "id": "obj-28",
                    "maxclass": "umenu",
                    "items": [
                        "Automatic managed track",
                        ",",
                        "Use selected MIDI track",
                        ",",
                        "Ask each time (select track)"
                    ],
                    "numinlets": 1,
                    "numoutlets": 3,
                    "outlettype": [
                        "int",
                        "",
                        ""
                    ],
                    "parameter_enable": 0,
                    "fontname": "Epilogue",
                    "fontsize": 9.0,
                    "bgcolor": [
                        0.1281,
                        0.1388,
                        0.1855,
                        1.0
                    ],
                    "textcolor": [
                        0.78,
                        0.76,
                        0.72,
                        1.0
                    ],
                    "patching_rect": [
                        16.0,
                        61.0,
                        157.0,
                        23.0
                    ],
                    "presentation": 1,
                    "presentation_rect": [
                        16.0,
                        61.0,
                        157.0,
                        23.0
                    ]
                }
            },
            {
                "box": {
                    "id": "obj-29",
                    "maxclass": "newobj",
                    "numinlets": 1,
                    "numoutlets": 1,
                    "outlettype": [
                        ""
                    ],
                    "patching_rect": [
                        960.0,
                        636.0,
                        126.0,
                        20.0
                    ],
                    "text": "prepend trackMode"
                }
            },
            {
                "box": {
                    "id": "obj-30",
                    "maxclass": "newobj",
                    "numinlets": 1,
                    "numoutlets": 1,
                    "outlettype": [
                        ""
                    ],
                    "patching_rect": [
                        1088.0,
                        636.0,
                        82.0,
                        20.0
                    ],
                    "text": "prepend set"
                }
            },
            {
                "box": {
                    "id": "obj-26",
                    "maxclass": "live.text",
                    "numinlets": 1,
                    "numoutlets": 2,
                    "outlettype": [
                        "",
                        ""
                    ],
                    "text": "Disconnected",
                    "texton": "Connected",
                    "mode": 1,
                    "rounded": 6.0,
                    "annotation": "Aerolux bridge connection status.",
                    "patching_rect": [
                        248.0,
                        8.0,
                        114.0,
                        22.0
                    ],
                    "presentation": 1,
                    "presentation_rect": [
                        248.0,
                        8.0,
                        114.0,
                        22.0
                    ],
                    "activebgcolor": [
                        0.12,
                        0.108,
                        0.14,
                        1.0
                    ],
                    "activebgoncolor": [
                        0.062,
                        0.19,
                        0.123,
                        1.0
                    ],
                    "activetextcolor": [
                        0.949,
                        0.392,
                        0.392,
                        1.0
                    ],
                    "activetextoncolor": [
                        0.306,
                        0.796,
                        0.443,
                        1.0
                    ],
                    "bgcolor": [
                        0.12,
                        0.108,
                        0.14,
                        1.0
                    ],
                    "bgoncolor": [
                        0.062,
                        0.19,
                        0.123,
                        1.0
                    ],
                    "textcolor": [
                        0.306,
                        0.796,
                        0.443,
                        1.0
                    ],
                    "textoffcolor": [
                        0.949,
                        0.392,
                        0.392,
                        1.0
                    ],
                    "bordercolor": [
                        1.0,
                        1.0,
                        1.0,
                        0.08
                    ],
                    "parameter_enable": 1,
                    "varname": "aeroluxConnectionStatus",
                    "saved_attribute_attributes": {
                        "valueof": {
                            "parameter_longname": "aeroluxConnectionStatus",
                            "parameter_shortname": "Connection",
                            "parameter_type": 2,
                            "parameter_mmin": 0.0,
                            "parameter_mmax": 1.0,
                            "parameter_enum": [
                                "Disconnected",
                                "Connected"
                            ],
                            "parameter_invisible": 2,
                            "parameter_linknames": 1,
                            "parameter_order": 0
                        }
                    }
                }
            },
            {
                "box": {
                    "id": "obj-51",
                    "maxclass": "newobj",
                    "numinlets": 1,
                    "numoutlets": 1,
                    "outlettype": [
                        ""
                    ],
                    "patching_rect": [
                        760.0,
                        580.0,
                        82.0,
                        20.0
                    ],
                    "text": "prepend set"
                }
            },
            {
                "box": {
                    "id": "obj-31",
                    "maxclass": "live.text",
                    "numinlets": 1,
                    "numoutlets": 2,
                    "outlettype": [
                        "",
                        ""
                    ],
                    "text": "Transport Sync: Off",
                    "texton": "Transport Sync: On",
                    "mode": 1,
                    "rounded": 6.0,
                    "annotation": "Gate all transport synchronization between Live and Aerolux.",
                    "patching_rect": [
                        16.0,
                        117.0,
                        166.0,
                        21.0
                    ],
                    "presentation": 1,
                    "presentation_rect": [
                        16.0,
                        117.0,
                        166.0,
                        21.0
                    ],
                    "activebgcolor": [
                        0.1281,
                        0.1388,
                        0.1855,
                        1.0
                    ],
                    "activebgoncolor": [
                        0.243,
                        0.206,
                        0.13,
                        1.0
                    ],
                    "activetextcolor": [
                        0.78,
                        0.76,
                        0.72,
                        1.0
                    ],
                    "activetextoncolor": [
                        1.0,
                        0.855,
                        0.522,
                        1.0
                    ],
                    "bgcolor": [
                        0.1281,
                        0.1388,
                        0.1855,
                        1.0
                    ],
                    "bgoncolor": [
                        0.243,
                        0.206,
                        0.13,
                        1.0
                    ],
                    "textcolor": [
                        1.0,
                        0.855,
                        0.522,
                        1.0
                    ],
                    "textoffcolor": [
                        0.78,
                        0.76,
                        0.72,
                        1.0
                    ],
                    "bordercolor": [
                        1.0,
                        1.0,
                        1.0,
                        0.08
                    ],
                    "parameter_enable": 1,
                    "varname": "aeroluxTransportSync",
                    "saved_attribute_attributes": {
                        "valueof": {
                            "parameter_longname": "aeroluxTransportSync",
                            "parameter_shortname": "Transport Sync",
                            "parameter_type": 2,
                            "parameter_mmin": 0.0,
                            "parameter_mmax": 1.0,
                            "parameter_enum": [
                                "off",
                                "on"
                            ],
                            "parameter_invisible": 2,
                            "parameter_linknames": 1,
                            "parameter_order": 0
                        }
                    }
                }
            },
            {
                "box": {
                    "id": "obj-32",
                    "maxclass": "newobj",
                    "numinlets": 1,
                    "numoutlets": 1,
                    "outlettype": [
                        ""
                    ],
                    "patching_rect": [
                        960.0,
                        672.0,
                        160.0,
                        20.0
                    ],
                    "text": "prepend transportSync"
                }
            },
            {
                "box": {
                    "id": "obj-33",
                    "maxclass": "newobj",
                    "numinlets": 1,
                    "numoutlets": 1,
                    "outlettype": [
                        ""
                    ],
                    "patching_rect": [
                        1124.0,
                        672.0,
                        82.0,
                        20.0
                    ],
                    "text": "prepend set"
                }
            },
            {
                "box": {
                    "id": "obj-34",
                    "maxclass": "live.text",
                    "numinlets": 1,
                    "numoutlets": 2,
                    "outlettype": [
                        "",
                        ""
                    ],
                    "text": "Preview Follow: Off",
                    "texton": "Preview Follow: On",
                    "mode": 1,
                    "rounded": 6.0,
                    "annotation": "Follow linked-effect previews with the transport clock.",
                    "patching_rect": [
                        188.0,
                        117.0,
                        166.0,
                        21.0
                    ],
                    "presentation": 1,
                    "presentation_rect": [
                        188.0,
                        117.0,
                        166.0,
                        21.0
                    ],
                    "activebgcolor": [
                        0.1281,
                        0.1388,
                        0.1855,
                        1.0
                    ],
                    "activebgoncolor": [
                        0.243,
                        0.206,
                        0.13,
                        1.0
                    ],
                    "activetextcolor": [
                        0.78,
                        0.76,
                        0.72,
                        1.0
                    ],
                    "activetextoncolor": [
                        1.0,
                        0.855,
                        0.522,
                        1.0
                    ],
                    "bgcolor": [
                        0.1281,
                        0.1388,
                        0.1855,
                        1.0
                    ],
                    "bgoncolor": [
                        0.243,
                        0.206,
                        0.13,
                        1.0
                    ],
                    "textcolor": [
                        1.0,
                        0.855,
                        0.522,
                        1.0
                    ],
                    "textoffcolor": [
                        0.78,
                        0.76,
                        0.72,
                        1.0
                    ],
                    "bordercolor": [
                        1.0,
                        1.0,
                        1.0,
                        0.08
                    ],
                    "parameter_enable": 1,
                    "varname": "aeroluxPreviewFollow",
                    "saved_attribute_attributes": {
                        "valueof": {
                            "parameter_longname": "aeroluxPreviewFollow",
                            "parameter_shortname": "Preview Follow",
                            "parameter_type": 2,
                            "parameter_mmin": 0.0,
                            "parameter_mmax": 1.0,
                            "parameter_enum": [
                                "off",
                                "on"
                            ],
                            "parameter_invisible": 2,
                            "parameter_linknames": 1,
                            "parameter_order": 0
                        }
                    }
                }
            },
            {
                "box": {
                    "id": "obj-35",
                    "maxclass": "newobj",
                    "numinlets": 1,
                    "numoutlets": 1,
                    "outlettype": [
                        ""
                    ],
                    "patching_rect": [
                        960.0,
                        704.0,
                        160.0,
                        20.0
                    ],
                    "text": "prepend previewFollow"
                }
            },
            {
                "box": {
                    "id": "obj-36",
                    "maxclass": "newobj",
                    "numinlets": 1,
                    "numoutlets": 1,
                    "outlettype": [
                        ""
                    ],
                    "patching_rect": [
                        1124.0,
                        704.0,
                        82.0,
                        20.0
                    ],
                    "text": "prepend set"
                }
            },
            {
                "box": {
                    "id": "obj-37",
                    "maxclass": "live.text",
                    "numinlets": 1,
                    "numoutlets": 2,
                    "outlettype": [
                        "",
                        ""
                    ],
                    "text": "Live \u2192 Aerolux: Off",
                    "texton": "Live \u2192 Aerolux: On",
                    "mode": 1,
                    "rounded": 6.0,
                    "annotation": "Let Live transport changes drive Aerolux.",
                    "patching_rect": [
                        16.0,
                        141.0,
                        166.0,
                        21.0
                    ],
                    "presentation": 1,
                    "presentation_rect": [
                        16.0,
                        141.0,
                        166.0,
                        21.0
                    ],
                    "activebgcolor": [
                        0.1281,
                        0.1388,
                        0.1855,
                        1.0
                    ],
                    "activebgoncolor": [
                        0.243,
                        0.206,
                        0.13,
                        1.0
                    ],
                    "activetextcolor": [
                        0.78,
                        0.76,
                        0.72,
                        1.0
                    ],
                    "activetextoncolor": [
                        1.0,
                        0.855,
                        0.522,
                        1.0
                    ],
                    "bgcolor": [
                        0.1281,
                        0.1388,
                        0.1855,
                        1.0
                    ],
                    "bgoncolor": [
                        0.243,
                        0.206,
                        0.13,
                        1.0
                    ],
                    "textcolor": [
                        1.0,
                        0.855,
                        0.522,
                        1.0
                    ],
                    "textoffcolor": [
                        0.78,
                        0.76,
                        0.72,
                        1.0
                    ],
                    "bordercolor": [
                        1.0,
                        1.0,
                        1.0,
                        0.08
                    ],
                    "parameter_enable": 1,
                    "varname": "aeroluxTransportFromLive",
                    "saved_attribute_attributes": {
                        "valueof": {
                            "parameter_longname": "aeroluxTransportFromLive",
                            "parameter_shortname": "Live to Aerolux",
                            "parameter_type": 2,
                            "parameter_mmin": 0.0,
                            "parameter_mmax": 1.0,
                            "parameter_enum": [
                                "off",
                                "on"
                            ],
                            "parameter_invisible": 2,
                            "parameter_linknames": 1,
                            "parameter_order": 0
                        }
                    }
                }
            },
            {
                "box": {
                    "id": "obj-38",
                    "maxclass": "live.text",
                    "numinlets": 1,
                    "numoutlets": 2,
                    "outlettype": [
                        "",
                        ""
                    ],
                    "text": "Aerolux \u2192 Live: Off",
                    "texton": "Aerolux \u2192 Live: On",
                    "mode": 1,
                    "rounded": 6.0,
                    "annotation": "Let Aerolux transport changes drive Live.",
                    "patching_rect": [
                        188.0,
                        141.0,
                        166.0,
                        21.0
                    ],
                    "presentation": 1,
                    "presentation_rect": [
                        188.0,
                        141.0,
                        166.0,
                        21.0
                    ],
                    "activebgcolor": [
                        0.1281,
                        0.1388,
                        0.1855,
                        1.0
                    ],
                    "activebgoncolor": [
                        0.243,
                        0.206,
                        0.13,
                        1.0
                    ],
                    "activetextcolor": [
                        0.78,
                        0.76,
                        0.72,
                        1.0
                    ],
                    "activetextoncolor": [
                        1.0,
                        0.855,
                        0.522,
                        1.0
                    ],
                    "bgcolor": [
                        0.1281,
                        0.1388,
                        0.1855,
                        1.0
                    ],
                    "bgoncolor": [
                        0.243,
                        0.206,
                        0.13,
                        1.0
                    ],
                    "textcolor": [
                        1.0,
                        0.855,
                        0.522,
                        1.0
                    ],
                    "textoffcolor": [
                        0.78,
                        0.76,
                        0.72,
                        1.0
                    ],
                    "bordercolor": [
                        1.0,
                        1.0,
                        1.0,
                        0.08
                    ],
                    "parameter_enable": 1,
                    "varname": "aeroluxTransportToLive",
                    "saved_attribute_attributes": {
                        "valueof": {
                            "parameter_longname": "aeroluxTransportToLive",
                            "parameter_shortname": "Aerolux to Live",
                            "parameter_type": 2,
                            "parameter_mmin": 0.0,
                            "parameter_mmax": 1.0,
                            "parameter_enum": [
                                "off",
                                "on"
                            ],
                            "parameter_invisible": 2,
                            "parameter_linknames": 1,
                            "parameter_order": 0
                        }
                    }
                }
            },
            {
                "box": {
                    "id": "obj-39",
                    "maxclass": "newobj",
                    "numinlets": 1,
                    "numoutlets": 1,
                    "outlettype": [
                        ""
                    ],
                    "patching_rect": [
                        960.0,
                        736.0,
                        190.0,
                        20.0
                    ],
                    "text": "prepend transportFromLive"
                }
            },
            {
                "box": {
                    "id": "obj-40",
                    "maxclass": "newobj",
                    "numinlets": 1,
                    "numoutlets": 1,
                    "outlettype": [
                        ""
                    ],
                    "patching_rect": [
                        960.0,
                        768.0,
                        190.0,
                        20.0
                    ],
                    "text": "prepend transportToLive"
                }
            },
            {
                "box": {
                    "id": "obj-41",
                    "maxclass": "newobj",
                    "numinlets": 1,
                    "numoutlets": 1,
                    "outlettype": [
                        ""
                    ],
                    "patching_rect": [
                        1160.0,
                        736.0,
                        82.0,
                        20.0
                    ],
                    "text": "prepend set"
                }
            },
            {
                "box": {
                    "id": "obj-42",
                    "maxclass": "newobj",
                    "numinlets": 1,
                    "numoutlets": 1,
                    "outlettype": [
                        ""
                    ],
                    "patching_rect": [
                        1160.0,
                        768.0,
                        82.0,
                        20.0
                    ],
                    "text": "prepend set"
                }
            },
            {
                "box": {
                    "id": "obj-27",
                    "maxclass": "comment",
                    "numinlets": 1,
                    "numoutlets": 0,
                    "text": "TRACK ASSIGNMENT",
                    "patching_rect": [
                        16.0,
                        44.0,
                        157.0,
                        13.0
                    ],
                    "presentation": 1,
                    "presentation_rect": [
                        16.0,
                        44.0,
                        157.0,
                        13.0
                    ],
                    "fontname": "Epilogue",
                    "fontsize": 9.0,
                    "fontface": 1,
                    "textcolor": [
                        0.66,
                        0.64,
                        0.6,
                        1.0
                    ]
                }
            },
            {
                "box": {
                    "id": "obj-44",
                    "maxclass": "comment",
                    "numinlets": 1,
                    "numoutlets": 0,
                    "text": "TRANSPORT & PREVIEW",
                    "patching_rect": [
                        16.0,
                        102.0,
                        338.0,
                        13.0
                    ],
                    "presentation": 1,
                    "presentation_rect": [
                        16.0,
                        102.0,
                        338.0,
                        13.0
                    ],
                    "fontname": "Epilogue",
                    "fontsize": 9.0,
                    "fontface": 1,
                    "textcolor": [
                        0.66,
                        0.64,
                        0.6,
                        1.0
                    ]
                }
            },
            {
                "box": {
                    "id": "obj-45",
                    "maxclass": "comment",
                    "numinlets": 1,
                    "numoutlets": 0,
                    "text": "No clip selected.",
                    "patching_rect": [
                        197.0,
                        71.0,
                        157.0,
                        14.0
                    ],
                    "presentation": 1,
                    "presentation_rect": [
                        197.0,
                        71.0,
                        157.0,
                        14.0
                    ],
                    "fontname": "Epilogue",
                    "fontsize": 9.0,
                    "textcolor": [
                        0.72,
                        0.7,
                        0.67,
                        1.0
                    ],
                    "textjustification": 1
                }
            },
            {
                "box": {
                    "id": "obj-46",
                    "maxclass": "newobj",
                    "numinlets": 1,
                    "numoutlets": 1,
                    "outlettype": [
                        ""
                    ],
                    "patching_rect": [
                        960.0,
                        848.0,
                        82.0,
                        20.0
                    ],
                    "text": "prepend set"
                }
            },
            {
                "box": {
                    "id": "obj-48",
                    "maxclass": "newobj",
                    "numinlets": 1,
                    "numoutlets": 1,
                    "outlettype": [
                        ""
                    ],
                    "patching_rect": [
                        760.0,
                        880.0,
                        72.0,
                        20.0
                    ],
                    "text": "loadbang"
                }
            },
            {
                "box": {
                    "id": "obj-47",
                    "maxclass": "panel",
                    "numinlets": 1,
                    "numoutlets": 0,
                    "patching_rect": [
                        8.0,
                        38.0,
                        173.0,
                        54.0
                    ],
                    "presentation": 1,
                    "presentation_rect": [
                        8.0,
                        38.0,
                        173.0,
                        54.0
                    ],
                    "mode": 0,
                    "background": 1,
                    "bgcolor": [
                        0.0995,
                        0.1106,
                        0.1588,
                        1.0
                    ],
                    "border": 1,
                    "bordercolor": [
                        1.0,
                        1.0,
                        1.0,
                        0.08
                    ],
                    "rounded": 8
                }
            },
            {
                "box": {
                    "id": "obj-49",
                    "maxclass": "panel",
                    "numinlets": 1,
                    "numoutlets": 0,
                    "patching_rect": [
                        189.0,
                        38.0,
                        173.0,
                        54.0
                    ],
                    "presentation": 1,
                    "presentation_rect": [
                        189.0,
                        38.0,
                        173.0,
                        54.0
                    ],
                    "mode": 0,
                    "background": 1,
                    "bgcolor": [
                        0.0995,
                        0.1106,
                        0.1588,
                        1.0
                    ],
                    "border": 1,
                    "bordercolor": [
                        1.0,
                        1.0,
                        1.0,
                        0.08
                    ],
                    "rounded": 8
                }
            },
            {
                "box": {
                    "id": "obj-43",
                    "maxclass": "panel",
                    "numinlets": 1,
                    "numoutlets": 0,
                    "patching_rect": [
                        8.0,
                        98.0,
                        354.0,
                        68.0
                    ],
                    "presentation": 1,
                    "presentation_rect": [
                        8.0,
                        98.0,
                        354.0,
                        68.0
                    ],
                    "mode": 0,
                    "background": 1,
                    "bgcolor": [
                        0.0995,
                        0.1106,
                        0.1588,
                        1.0
                    ],
                    "border": 1,
                    "bordercolor": [
                        1.0,
                        1.0,
                        1.0,
                        0.08
                    ],
                    "rounded": 8
                }
            },
            {
                "box": {
                    "id": "obj-50",
                    "maxclass": "panel",
                    "numinlets": 1,
                    "numoutlets": 0,
                    "patching_rect": [
                        0.0,
                        0.0,
                        370.0,
                        172.0
                    ],
                    "presentation": 1,
                    "presentation_rect": [
                        0.0,
                        0.0,
                        370.0,
                        172.0
                    ],
                    "mode": 0,
                    "background": 1,
                    "bgcolor": [
                        0.0471,
                        0.0588,
                        0.1098,
                        1.0
                    ],
                    "rounded": 0
                }
            }
        ],
        "lines": [
            {
                "patchline": {
                    "destination": [
                        "obj-2",
                        0
                    ],
                    "source": [
                        "obj-1",
                        0
                    ]
                }
            },
            {
                "patchline": {
                    "destination": [
                        "obj-10",
                        0
                    ],
                    "source": [
                        "obj-11",
                        1
                    ]
                }
            },
            {
                "patchline": {
                    "destination": [
                        "obj-10",
                        0
                    ],
                    "order": 0,
                    "source": [
                        "obj-11",
                        0
                    ]
                }
            },
            {
                "patchline": {
                    "destination": [
                        "obj-6",
                        0
                    ],
                    "order": 1,
                    "source": [
                        "obj-11",
                        0
                    ]
                }
            },
            {
                "patchline": {
                    "destination": [
                        "obj-13",
                        0
                    ],
                    "source": [
                        "obj-12",
                        0
                    ]
                }
            },
            {
                "patchline": {
                    "destination": [
                        "obj-11",
                        1
                    ],
                    "source": [
                        "obj-13",
                        0
                    ]
                }
            },
            {
                "patchline": {
                    "destination": [
                        "obj-15",
                        0
                    ],
                    "source": [
                        "obj-14",
                        0
                    ]
                }
            },
            {
                "patchline": {
                    "destination": [
                        "obj-11",
                        0
                    ],
                    "source": [
                        "obj-15",
                        0
                    ]
                }
            },
            {
                "patchline": {
                    "destination": [
                        "obj-11",
                        0
                    ],
                    "source": [
                        "obj-6",
                        0
                    ]
                }
            },
            {
                "patchline": {
                    "destination": [
                        "obj-6",
                        0
                    ],
                    "source": [
                        "obj-7",
                        0
                    ]
                }
            },
            {
                "patchline": {
                    "destination": [
                        "obj-18",
                        0
                    ],
                    "source": [
                        "obj-8",
                        0
                    ]
                }
            },
            {
                "patchline": {
                    "source": [
                        "obj-11",
                        1
                    ],
                    "destination": [
                        "obj-21",
                        0
                    ]
                }
            },
            {
                "patchline": {
                    "source": [
                        "obj-21",
                        0
                    ],
                    "destination": [
                        "obj-22",
                        0
                    ]
                }
            },
            {
                "patchline": {
                    "source": [
                        "obj-22",
                        0
                    ],
                    "destination": [
                        "obj-8",
                        0
                    ]
                }
            },
            {
                "patchline": {
                    "source": [
                        "obj-8",
                        0
                    ],
                    "destination": [
                        "obj-23",
                        0
                    ]
                }
            },
            {
                "patchline": {
                    "source": [
                        "obj-23",
                        0
                    ],
                    "destination": [
                        "obj-11",
                        1
                    ]
                }
            },
            {
                "patchline": {
                    "source": [
                        "obj-11",
                        1
                    ],
                    "destination": [
                        "obj-24",
                        0
                    ]
                }
            },
            {
                "patchline": {
                    "source": [
                        "obj-28",
                        0
                    ],
                    "destination": [
                        "obj-29",
                        0
                    ]
                }
            },
            {
                "patchline": {
                    "source": [
                        "obj-29",
                        0
                    ],
                    "destination": [
                        "obj-11",
                        1
                    ]
                }
            },
            {
                "patchline": {
                    "source": [
                        "obj-24",
                        2
                    ],
                    "destination": [
                        "obj-30",
                        0
                    ]
                }
            },
            {
                "patchline": {
                    "source": [
                        "obj-30",
                        0
                    ],
                    "destination": [
                        "obj-28",
                        0
                    ]
                }
            },
            {
                "patchline": {
                    "source": [
                        "obj-24",
                        0
                    ],
                    "destination": [
                        "obj-51",
                        0
                    ]
                }
            },
            {
                "patchline": {
                    "source": [
                        "obj-51",
                        0
                    ],
                    "destination": [
                        "obj-26",
                        0
                    ]
                }
            },
            {
                "patchline": {
                    "source": [
                        "obj-31",
                        0
                    ],
                    "destination": [
                        "obj-32",
                        0
                    ]
                }
            },
            {
                "patchline": {
                    "source": [
                        "obj-32",
                        0
                    ],
                    "destination": [
                        "obj-11",
                        1
                    ]
                }
            },
            {
                "patchline": {
                    "source": [
                        "obj-24",
                        3
                    ],
                    "destination": [
                        "obj-33",
                        0
                    ]
                }
            },
            {
                "patchline": {
                    "source": [
                        "obj-33",
                        0
                    ],
                    "destination": [
                        "obj-31",
                        0
                    ]
                }
            },
            {
                "patchline": {
                    "source": [
                        "obj-34",
                        0
                    ],
                    "destination": [
                        "obj-35",
                        0
                    ]
                }
            },
            {
                "patchline": {
                    "source": [
                        "obj-35",
                        0
                    ],
                    "destination": [
                        "obj-11",
                        1
                    ]
                }
            },
            {
                "patchline": {
                    "source": [
                        "obj-24",
                        4
                    ],
                    "destination": [
                        "obj-36",
                        0
                    ]
                }
            },
            {
                "patchline": {
                    "source": [
                        "obj-36",
                        0
                    ],
                    "destination": [
                        "obj-34",
                        0
                    ]
                }
            },
            {
                "patchline": {
                    "source": [
                        "obj-37",
                        0
                    ],
                    "destination": [
                        "obj-39",
                        0
                    ]
                }
            },
            {
                "patchline": {
                    "source": [
                        "obj-39",
                        0
                    ],
                    "destination": [
                        "obj-11",
                        1
                    ]
                }
            },
            {
                "patchline": {
                    "source": [
                        "obj-38",
                        0
                    ],
                    "destination": [
                        "obj-40",
                        0
                    ]
                }
            },
            {
                "patchline": {
                    "source": [
                        "obj-40",
                        0
                    ],
                    "destination": [
                        "obj-11",
                        1
                    ]
                }
            },
            {
                "patchline": {
                    "source": [
                        "obj-24",
                        5
                    ],
                    "destination": [
                        "obj-41",
                        0
                    ]
                }
            },
            {
                "patchline": {
                    "source": [
                        "obj-41",
                        0
                    ],
                    "destination": [
                        "obj-37",
                        0
                    ]
                }
            },
            {
                "patchline": {
                    "source": [
                        "obj-24",
                        6
                    ],
                    "destination": [
                        "obj-42",
                        0
                    ]
                }
            },
            {
                "patchline": {
                    "source": [
                        "obj-42",
                        0
                    ],
                    "destination": [
                        "obj-38",
                        0
                    ]
                }
            },
            {
                "patchline": {
                    "source": [
                        "obj-24",
                        1
                    ],
                    "destination": [
                        "obj-46",
                        0
                    ]
                }
            },
            {
                "patchline": {
                    "source": [
                        "obj-46",
                        0
                    ],
                    "destination": [
                        "obj-45",
                        0
                    ]
                }
            },
            {
                "patchline": {
                    "source": [
                        "obj-48",
                        0
                    ],
                    "destination": [
                        "obj-7",
                        0
                    ]
                }
            }
        ],
        "parameters": {
            "obj-18": [
                "Aerolux Session State",
                "Session",
                0
            ],
            "obj-14": [
                "aeroluxImportClip",
                "Import Clip",
                0
            ],
            "obj-26": [
                "aeroluxConnectionStatus",
                "Connection",
                0
            ],
            "obj-31": [
                "aeroluxTransportSync",
                "Transport Sync",
                0
            ],
            "obj-34": [
                "aeroluxPreviewFollow",
                "Preview Follow",
                0
            ],
            "obj-37": [
                "aeroluxTransportFromLive",
                "Live to Aerolux",
                0
            ],
            "obj-38": [
                "aeroluxTransportToLive",
                "Aerolux to Live",
                0
            ],
            "parameterbanks": {
                "0": {
                    "index": 0,
                    "name": "",
                    "parameters": [
                        "-",
                        "-",
                        "-",
                        "-",
                        "-",
                        "-",
                        "-",
                        "-"
                    ],
                    "buttons": [
                        "-",
                        "-",
                        "-",
                        "-",
                        "-",
                        "-",
                        "-",
                        "-"
                    ]
                }
            },
            "inherited_shortname": 1
        },
        "latency": 0,
        "is_mpe": 0,
        "external_mpe_tuning_enabled": 0,
        "minimum_live_version": "",
        "minimum_max_version": "",
        "platform_compatibility": 0,
        "project": {
            "version": 1,
            "creationdate": 3590052786,
            "modificationdate": 3590052786,
            "viewrect": [
                0.0,
                0.0,
                300.0,
                500.0
            ],
            "autoorganize": 1,
            "hideprojectwindow": 1,
            "showdependencies": 1,
            "autolocalize": 0,
            "contents": {
                "patchers": {}
            },
            "layout": {},
            "searchpath": {},
            "detailsvisible": 0,
            "amxdtype": 1835887981,
            "readonly": 0,
            "devpathtype": 0,
            "devpath": ".",
            "sortmode": 0,
            "viewmode": 0,
            "includepackages": 0
        },
        "autosave": 0,
        "saved_attribute_attributes": {
            "default_plcolor": {
                "expression": ""
            }
        },
        "oscreceiveudpport": 0,
        "integercoordinates": 1,
        "openinpresentation": 1,
        "devicewidth": 370.0
    }
}
