"""Pi Notes accounts: the main key (NOTES_KEY) is the admin; it makes keys for other people.

Each person has a name, a colour, their own key and what they may do:
  notes   their own notebooks (private: kept apart from everyone else's, under users/<id>/)
  create  their own presentations and designs (and copies of ones they can open)
Presentations they don't own are opened when the admin (or the presentation's owner) adds them to it,
to look or to edit; everyone in it sees who is there by their name.

Storage: DATA_DIR/accounts.json
  {"rev", "admin": {"name", "color"}, "users": [{"id", "name", "color", "keyHash", "keyHint",
   "created", "lastSeen", "disabled", "perms": {"notes", "create"}}]}
Keys are never stored, only their SHA-256: a lost key is replaced by a new one (the old one stops).
"""

import hashlib
import hmac
import json
import os
import re
import secrets
import time
from pathlib import Path

COLORS = ["#e8590c", "#1971c2", "#2f9e44", "#9c36b5", "#c2255c", "#0c8599", "#f08c00", "#5f3dc4", "#d6336c", "#087f5b"]
NAME_RE = re.compile(r"[\x00-\x1f]")
COLOR_RE = re.compile(r"^#[0-9a-fA-F]{6}$")

S = {"path": None, "data": None, "admin_key": "", "by_hash": {}, "saved_seen": 0.0, "listeners": []}


def setup(data_dir, admin_key):
    S["path"] = Path(data_dir) / "accounts.json"
    S["admin_key"] = admin_key or ""
    load()


def load():
    try:
        data = json.loads(S["path"].read_text())
    except (OSError, ValueError):
        data = {}
    data.setdefault("rev", 0)
    data.setdefault("admin", {"name": "Owner", "color": "#1971c2"})
    data.setdefault("users", [])
    S["data"] = data
    S["by_hash"] = {u["keyHash"]: u for u in data["users"] if u.get("keyHash")}


def save():
    data = S["data"]
    data["rev"] = data.get("rev", 0) + 1
    S["path"].parent.mkdir(parents=True, exist_ok=True)
    tmp = S["path"].with_suffix(".tmp")
    tmp.write_text(json.dumps(data, separators=(",", ":")))
    os.replace(tmp, S["path"])
    S["by_hash"] = {u["keyHash"]: u for u in data["users"] if u.get("keyHash")}
    S["saved_seen"] = time.time()


def on_change(fn):
    """fn(user_id, why): called when someone's key, permissions or account changes (to drop their old rights)."""
    S["listeners"].append(fn)


def _changed(uid, why):
    for fn in S["listeners"]:
        try:
            fn(uid, why)
        except Exception:
            pass


def hash_key(key):
    return hashlib.sha256(key.encode()).hexdigest()


def clean_name(name, default="Someone"):
    name = NAME_RE.sub("", str(name or "")).strip()[:40]
    return name or default


def clean_perms(p, base=None):
    out = dict(base or {"notes": False, "create": False})
    if isinstance(p, dict):
        for k in ("notes", "create"):
            if k in p:
                out[k] = bool(p[k])
    return out


def public(u, admin=False):
    if admin:
        a = S["data"]["admin"]
        return {"id": "admin", "name": a.get("name") or "Owner", "color": a.get("color") or "#1971c2", "admin": True,
                "perms": {"notes": True, "create": True}}
    return {"id": u["id"], "name": u["name"], "color": u["color"], "admin": False, "perms": clean_perms(u.get("perms"))}


def identify(key):
    """The account a key opens (its public view), or None. Doesn't count failures (the caller does)."""
    if not key or len(key) > 200:
        return None
    if S["admin_key"] and hmac.compare_digest(key.encode(), S["admin_key"].encode()):
        return public(None, admin=True)
    u = S["by_hash"].get(hash_key(key))
    if not u or u.get("disabled"):
        return None
    now = time.time()
    u["lastSeen"] = now
    if now - S["saved_seen"] > 300:          # last seen: kept now and then, not on every call
        save()
    return public(u)


def user(uid):
    for u in S["data"]["users"]:
        if u["id"] == uid:
            return u
    return None


def name_of(uid):
    if not uid or uid == "admin":
        return S["data"]["admin"].get("name") or "Owner"
    u = user(uid)
    return u["name"] if u else "Someone"


def people():
    """Everyone's name and colour (for choosing who to add to a presentation)."""
    a = public(None, admin=True)
    out = [{"id": a["id"], "name": a["name"], "color": a["color"]}]
    out += [{"id": u["id"], "name": u["name"], "color": u["color"]} for u in S["data"]["users"] if not u.get("disabled")]
    return out


def users():
    return [dict(public(u), keyHint=u.get("keyHint", ""), created=u.get("created", 0), lastSeen=u.get("lastSeen", 0),
                 disabled=bool(u.get("disabled"))) for u in S["data"]["users"]]


def _new_key():
    return "pn-" + secrets.token_urlsafe(18)


def create(name, perms=None, color=None):
    taken = {u["color"] for u in S["data"]["users"]}
    if not (color and COLOR_RE.match(color)):
        color = next((c for c in COLORS if c not in taken), COLORS[len(S["data"]["users"]) % len(COLORS)])
    while True:
        uid = "u" + secrets.token_hex(5)
        if not user(uid):
            break
    key = _new_key()
    u = {"id": uid, "name": clean_name(name), "color": color, "keyHash": hash_key(key), "keyHint": key[-4:],
         "created": time.time(), "lastSeen": 0, "disabled": False, "perms": clean_perms(perms, {"notes": True, "create": True})}
    S["data"]["users"].append(u)
    save()
    return public(u), key


def update(uid, patch):
    u = user(uid)
    if not u:
        return None
    why = None
    if "name" in patch:
        u["name"] = clean_name(patch["name"], u["name"])
        why = why or "name"
    if "color" in patch and COLOR_RE.match(str(patch["color"] or "")):
        u["color"] = patch["color"]
        why = why or "name"
    if "perms" in patch:
        u["perms"] = clean_perms(patch["perms"], u.get("perms"))
        why = "perms"
    if "disabled" in patch:
        u["disabled"] = bool(patch["disabled"])
        why = "disabled" if u["disabled"] else "perms"
    save()
    if why:
        _changed(uid, why)
    return public(u)


def update_admin(patch):
    a = S["data"]["admin"]
    if "name" in patch:
        a["name"] = clean_name(patch["name"], a.get("name") or "Owner")
    if "color" in patch and COLOR_RE.match(str(patch["color"] or "")):
        a["color"] = patch["color"]
    save()
    _changed("admin", "name")
    return public(None, admin=True)


def new_key(uid):
    u = user(uid)
    if not u:
        return None
    key = _new_key()
    u["keyHash"] = hash_key(key)
    u["keyHint"] = key[-4:]
    save()
    _changed(uid, "key")
    return key


def delete(uid):
    u = user(uid)
    if not u:
        return False
    S["data"]["users"].remove(u)
    save()
    _changed(uid, "deleted")
    return True
