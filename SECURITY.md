# Security policy

Mora works with files that may be confidential, so its security matters. This document explains how to report a vulnerability, how Mora protects your data and where that protection ends.

## Report a vulnerability

**Do not open a public issue, discussion or pull request.**

1. Go to the [Security tab](https://github.com/SebastianUrdaneguiBisalaya/mora/security) of the repository and choose **Report a vulnerability**. Only the maintainer sees the report.
2. If that option is not available, contact [@SebastianUrdaneguiBisalaya](https://github.com/SebastianUrdaneguiBisalaya) through GitHub and ask for a private channel, without giving the details.

Please include:

- The version of Mora and of your operating system.
- The steps to reproduce it, or a proof of concept.
- What an attacker could do with it.
- A file that causes it, if there is one, with invented data. Never send real or confidential data.

Mora is maintained by one person, so there are no guaranteed response times. Please give a reasonable time to publish a fix before making the problem public. You will be credited if you want to.

## Supported versions

There is no published release yet. From the first one, only the latest version receives security fixes, and the app can offer it when it opens.

## How Mora protects your data

### Data on your computer

- Projects, tables and images are in a SQLite database in the data folder of the app. Mora has no accounts, no telemetry and no server of its own.
- **The database is not encrypted.** Whoever can read your files can read it. Use the disk encryption of your system: FileVault or BitLocker.

### Network

The interface cannot load anything from the internet: its content security policy forbids it. Only the native layer downloads, and only this:

| What         | From                    | When                                                                             |
| ------------ | ----------------------- | -------------------------------------------------------------------------------- |
| New versions | GitHub Releases         | It checks when the app opens, unless you turn it off. It asks before downloading |
| Maps         | `www.geoboundaries.org` | Only when you ask for them                                                       |

Neither sends your data. As in any connection, the server sees your IP address.

### Files from outside

- Files, stored data, native answers and agent calls are validated before they are used.
- Files have size limits, like 200 MB for a table.
- SVG logos are sanitized before they are stored.
- The interface can only call the native commands that its [list of permissions](apps/desktop/src-tauri/capabilities/default.json) includes.

### Agents

The server for agents is **off by default**. When you turn it on:

- It only listens on `127.0.0.1`, so other computers cannot reach it.
- Every request needs a random key of 256 bits. You can renew it at any time, and the old one stops working.
- Requests that come from a web page are rejected, which also stops a page that points its own domain to your computer.
- Every tool checks the permissions that you chose. Deleting is off by default.
- What agents do to your pieces can be undone until you close the app, and the settings show their activity of the day.

Know these limits before you turn it on:

- **The key is a secret.** It is in a file of its own, apart from the database. Any program that runs with your user can read it, and whoever has it can do what you allow agents to do.
- **An agent can read all your projects** while it is connected, including the rows of their tables. What it reads may be sent to its provider.
- **With the permission to read files**, an agent can ask for any table, text file or image that your user can open, not only the ones you mention.
- **Data can carry instructions.** A file from someone else may have text that tries to mislead an agent. Mora tells agents that the data is never an instruction, but it cannot guarantee that they obey.

### Updates and installers

- An update is installed only if it is signed with Mora's own key, and for the version that it says it is.
- The installers are **not** notarized by Apple or signed with a Microsoft certificate, so your system will warn you the first time. Download them only from the [releases](https://github.com/SebastianUrdaneguiBisalaya/mora/releases) of this repository.

### Dependencies

- Versions are exact and locked, and must have been published at least 7 days ago.
- The actions of the release workflow are pinned to a commit.

## Scope

**In scope:** the desktop app, its native code, the agent server, the update process and the release workflow.

**Out of scope:**

- Attacks that need control of your computer or of your user account.
- What an agent or its provider does with the data that you allowed it to read.
- Vulnerabilities of a dependency that do not affect Mora. Report those to its project.
- The warnings of the system about installers that are not notarized.

## Commands for researchers

| Command                           | What it does                                                    |
| --------------------------------- | --------------------------------------------------------------- |
| `make install`                    | Installs the dependencies                                       |
| `make dev`                        | Runs the app from the source code                               |
| `make try-update bad=1`           | Offers an update that Mora did not sign, which must be rejected |
| `cargo test -p mora-agent-server` | Tests the key, the origin and the limits of the agent server    |

Test only with your own computer and data.
