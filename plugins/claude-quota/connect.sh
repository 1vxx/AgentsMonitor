#!/bin/bash
# Asks for the VM2API address and Master Key and saves them for Claude Desktop and the terminal.
# The key is neither shown nor passed as an argument, where other programs could see it.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"

desktop() { claude --plugin-dir "$here" plugin configure agentsmon-quota@inline "$@"; }
terminal() { claude plugin configure agentsmon-quota@agentsmon "$@"; }

read -rp "VM2API address, such as https://vm2api.example.com: " url
url="${url//[[:space:]]/}"
case "$url" in
  http://?* | https://?*) ;;
  *) echo "The address has to start with https:// or http://. Nothing was saved." >&2; exit 1 ;;
esac

# Hidden before the prompt appears, so a quick paste isn't shown either
if [ -t 0 ]; then trap 'stty echo' EXIT; stty -echo; fi
read -rp "Master Key (stays hidden as you paste it), then Return: " key
if [ -t 0 ]; then stty echo; trap - EXIT; fi
echo
key="${key//[[:space:]]/}"
if [ -z "$key" ]; then echo "No key was received. Nothing was saved." >&2; exit 1; fi
echo "Received a key of ${#key} characters."
case "$key" in sk-vm-*) echo "That is an sk-vm key, which can't read limits. Use VM2API_API_KEY. Nothing was saved." >&2; exit 1 ;; esac

values() { printf %s "$key" | jq -Rs --arg url "$url" '{url: $url, key: .}'; }
values | desktop --values-stdin >/dev/null
desktop --json | jq -e '.configured | index("url") and index("key")' >/dev/null ||
  { echo "Claude Desktop's copy wasn't saved." >&2; exit 1; }
echo "Saved for Claude Desktop."
if values | terminal --values-stdin >/dev/null 2>&1; then echo "Saved for the terminal."; else echo "Not saved for the terminal: the plugin isn't installed there."; fi
echo "Now quit Claude Desktop fully, open it again and send a message."
