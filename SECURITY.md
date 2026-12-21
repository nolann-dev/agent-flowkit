# Security Policy

## Supported versions

Security fixes are made for the latest 0.x release. Earlier 0.x releases are not supported.

| Version | Supported |
| --- | --- |
| Latest 0.x | Yes |
| Earlier 0.x | No |

## Reporting a vulnerability

Report a vulnerability privately through GitHub security advisories for this repository. On the repository page, open the **Security** tab and choose **Report a vulnerability**. Please do not open a public issue for a vulnerability.

Include:

- the flowkit version and the affected target or asset;
- the command or file that triggers the issue;
- reproduction steps and the observed impact.

## Security model

- **No telemetry.** The CLI collects and sends nothing.
- **No network by default.** The installed CLI makes no network access except the explicit `--with-deps` path, which runs `git clone` for the pinned `obra/superpowers` tag. Default `sync` and `doctor` are offline.
- **No script execution from assets or clones.** Flowkit never executes scripts found in skills, agents, rules, or a superpowers checkout. `git clone` is the only external process the CLI runs.
- **Zero runtime npm dependencies.** The CLI and tests use Node 20+ built-in modules. The DSH host plugin imports `@deepseek-ai/dsh-skill-filesystem` as an optional peer dependency; the CLI does not require it.
- **Ownership before writes.** `sync` aborts on conflicts with unmanaged files, does not overwrite user-modified managed items, and `unlink` removes only recorded managed entries.
