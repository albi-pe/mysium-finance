#!/usr/bin/env python3
"""Build the unsigned Mysium Finance share-sheet Shortcut.

  python3 scripts/build-shortcut.py https://finance.example.com   # writes packages/web/public/shortcut/mysium-finance.unsigned.plist

Workflow: ask for the upload token once at import (an Import Question, so no token
is ever in this repository) -> for each shared file, POST it as multipart `file` to
/api/ingest with `Authorization: Bearer <token>` -> show the response's `message`.

iOS refuses unsigned shortcuts; sign it on a Mac with scripts/sign-shortcut.sh.
The WF* keys follow the format Shortcuts itself exports; verify on the phone after
signing, since Apple does not document it.
"""
import plistlib
import uuid
from pathlib import Path

import sys

if len(sys.argv) != 2 or not sys.argv[1].startswith("https://"):
    sys.exit("usage: python3 scripts/build-shortcut.py https://finance.example.com")
BASE = sys.argv[1].rstrip("/")
URL = f"{BASE}/api/ingest"
OBJ = "￼"  # Shortcuts' placeholder for an inline variable


def text(s, attachments=None):
    return {
        "Value": {"string": s, "attachmentsByRange": attachments or {}},
        "WFSerializationType": "WFTextTokenString",
    }


def attachment(value):
    return {"Value": value, "WFSerializationType": "WFTextTokenAttachment"}


def var(name):
    return {"Type": "Variable", "VariableName": name}


def output(uid, name):
    return {"Type": "ActionOutput", "OutputUUID": uid, "OutputName": name}


def action(ident, **params):
    return {"WFWorkflowActionIdentifier": f"is.workflow.actions.{ident}", "WFWorkflowActionParameters": params}


# Stable ids, so rebuilding produces the same file and a diff shows real changes.
token_text, request, message, loop = (
    str(uuid.uuid5(uuid.NAMESPACE_URL, f"{URL}#{n}")).upper() for n in ("token", "request", "message", "loop")
)

actions = [
    # 0: the token, filled in by the Import Question below.
    action("gettext", UUID=token_text, WFTextActionText=""),
    action("setvariable", WFVariableName="Token", WFInput=attachment(output(token_text, "Text"))),
    action("repeat.each", GroupingIdentifier=loop, WFControlFlowMode=0, WFInput=attachment({"Type": "ExtensionInput"})),
    action(
        "downloadurl",
        UUID=request,
        WFURL=URL,
        WFHTTPMethod="POST",
        WFHTTPBodyType="Form",
        ShowHeaders=True,
        WFHTTPHeaders={
            "Value": {
                "WFDictionaryFieldValueItems": [
                    {"WFItemType": 0, "WFKey": text("Authorization"), "WFValue": text(f"Bearer {OBJ}", {"{7, 1}": var("Token")})}
                ]
            },
            "WFSerializationType": "WFDictionaryFieldValue",
        },
        WFFormValues={
            "Value": {"WFDictionaryFieldValueItems": [{"WFItemType": 5, "WFKey": text("file"), "WFValue": attachment(var("Repeat Item"))}]},
            "WFSerializationType": "WFDictionaryFieldValue",
        },
    ),
    action("getvalueforkey", UUID=message, WFDictionaryKey="message", WFInput=attachment(output(request, "Contents of URL"))),
    action("notification", WFNotificationActionTitle="Mysium Finance", WFNotificationActionBody=text(OBJ, {"{0, 1}": output(message, "Dictionary Value")})),
    action("repeat.each", GroupingIdentifier=loop, WFControlFlowMode=2),
]

shortcut = {
    "WFWorkflowName": "Mysium Finance",
    "WFWorkflowClientVersion": "2607.0.2",
    "WFWorkflowMinimumClientVersion": 900,
    "WFWorkflowMinimumClientVersionString": "900",
    "WFWorkflowIcon": {"WFWorkflowIconStartColor": 463140863, "WFWorkflowIconGlyphNumber": 59511},
    "WFWorkflowTypes": ["ActionExtension"],
    "WFWorkflowInputContentItemClasses": ["WFPDFContentItem", "WFImageContentItem", "WFGenericFileContentItem"],
    "WFWorkflowImportQuestions": [
        {
            "ActionIndex": 0,
            "Category": "Parameter",
            "ParameterKey": "WFTextActionText",
            "Text": f"Paste your upload token from {BASE} → Settings → Upload tokens",
            "DefaultValue": "",
        }
    ],
    "WFWorkflowActions": actions,
}

out = Path(__file__).resolve().parent.parent / "packages/web/public/shortcut/mysium-finance.unsigned.plist"
out.parent.mkdir(parents=True, exist_ok=True)
out.write_bytes(plistlib.dumps(shortcut, fmt=plistlib.FMT_XML, sort_keys=True))
print(f"wrote {out}")
