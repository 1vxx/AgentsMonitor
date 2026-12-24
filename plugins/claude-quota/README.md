# agentsmon-quota for Claude Desktop

Shows the five-hour and seven-day limits of several Claude accounts in a pane beside the chat, for Claude Desktop working through an API. It only displays: it reads them from your VM2API server, and doesn't switch accounts.

In any other session, with a Claude subscription or in a terminal, the plugin stays out of sight: no button, no command, and no request to the server.

It is separate from the [agentsmon plugin](../claude-code/README.md), which reports sessions to the daemon. Each works without the other, and this one doesn't need the daemon.

## Use it

```bash
claude plugin marketplace add /path/to/AgentsMonitor
```

```bash
claude plugin install agentsmon-quota@agentsmon
```

In every Claude Desktop session through an API started afterwards, a small button under the message box shows what is left of both limits, such as `5h 80% 7d 37%`. A number turns yellow with 20% left and red with 5%. With several accounts it is the one with the most room, by name. Click it to open the pane.

There are commands too:

| Command | Opens |
| --- | --- |
| `/quota` | The pane: every account with its limits, the one closest to a limit first |
| `/quota mini` | The pane in its small form, where the app shows one |

With one account the pane is given over to it, with a large dial for each limit: the lit ticks are what is used, each 2% of the limit. With several, each account has a row of small dials. A dial turns yellow at 80% used and red at 95%.

- **Most room.** Accounts are compared by what they can still be used for, not by percent alone: what is left of the limit that runs out first, times 1 for Pro, 5 for Max and 20 for Ultra (Max 20x). So 15% of an Ultra account is more than all of a Pro one. A plan that isn't known counts as Pro. The factors are the plans' names (Max 5x, Max 20x); the server doesn't give exact sizes, and the weekly limits may differ by others.
- **Refresh.** The server is asked once a minute while a session is open on screen. All open sessions share one reading. **Refresh** asks at once. The numbers are as fresh as the server's own: VM2API updates an account's limits from the replies to its requests, so an account nobody uses through it can stay on older ones.
- **Alerts.** A toast says how much is left when 80% of a limit is used and again at 95%, once per window across all sessions, and names the account with the most room.
- **Failures.** The button and the pane say what went wrong, and the pane what to do about it. Numbers read before stay, with their age, and the button puts a `!` before them.

## Connect your server

| Option | Default | Meaning |
| --- | --- | --- |
| `url` | empty | Root address of your [VM2API](https://github.com/dofastted/vm2api) server, such as `https://vm2api.example.com`, with its path prefix if it has one |
| `key` | empty | The server's Master Key (`VM2API_API_KEY`). An `sk-vm-…` key can't read the panel |

Run this in a terminal, from the root of this repository. It asks for both, keeps the key hidden, and needs `jq`:

```bash
plugins/claude-quota/connect.sh
```

Then restart Claude Desktop. Sessions started afterwards use the server.

Claude Desktop reads the options under `agentsmon-quota@inline`, which is where the script saves them. `/plugin` in a terminal sets another copy, which Desktop doesn't read.

The Master Key can manage the whole server. Claude Code keeps it in its secure storage, not in the settings file. The plugin sends it only to the address you set, follows no redirect with it, and neither stores nor shows it. Use an `https` address unless the server is on this machine: over `http`, others on the network can read the key.

## What it reads

Two `GET` requests, written against VM2API v2.0.253:

| Request | Used for |
| --- | --- |
| `/api/panel/usage` | Each account's address, its share used of the five-hour and seven-day limits, and when they reset. **Refresh** adds `?refresh=1`, which skips the server's own short-lived copy |
| `/api/panel/vms` | Leaving out accounts of other platforms, and the plan (`Pro`, `Max`, or `Ultra` for Max 20x) |

- An account is named by its email, else its slot, else its account id. Slots that share an email are told apart by slot.
- A number the server doesn't have is shown as **Unknown**, never as 0%. A limit past its reset shows a dash until new numbers arrive; once the server says 0% it is shown as unused.
- An account whose slot isn't in the list is kept, since nothing says it belongs to another platform.

A server with another format needs a change in one file, [`hooks/source.ts`](hooks/source.ts).

## Development

Claude Code runs a copy made when the plugin was installed. After a change, raise `version` in `.claude-plugin/plugin.json`, then:

```bash
claude plugin update agentsmon-quota@agentsmon
```

Sessions started afterwards use it. To check a change first:

```bash
claude plugin validate plugins/claude-quota
```

```bash
claude plugin test plugins/claude-quota
```
