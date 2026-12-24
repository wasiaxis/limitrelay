# Code signing policy

**Today the release files are not code signed.** The project intends to apply to SignPath Foundation, which signs open source software free of charge; nothing here means that it has been accepted. Until then, check a download against `SHA256SUMS` on the same release.

## What would be signed

Only `LimitRelay-Setup-x64.exe`, built by GitHub Actions from a tagged commit of this repository (`.github/workflows/release.yml`, `packaging/windows/`). Nothing built on a personal computer is signed. The Node.js inside is the official build, unchanged, checked against the checksums Node.js publishes; it keeps its own signature and licence.

## Who does what

| Role | Who |
|------|-----|
| Authors: may change the source | [@waseemsammaai](https://github.com/waseemsammaai) |
| Reviewers: review every change from anyone else | [@waseemsammaai](https://github.com/waseemsammaai) |
| Approvers: approve each signing request by hand | [@waseemsammaai](https://github.com/waseemsammaai) |

Everyone in these roles uses two-factor authentication on GitHub and on the signing service.

## Privacy

LimitRelay has no server and sends no telemetry. Everything it sends over the network, and how to turn it off, is listed in [SECURITY.md](SECURITY.md#what-leaves-your-computer).

## Removing it

- **Windows setup:** Settings, Apps, Installed apps, LimitRelay, Uninstall.
- **Linux `.run`:** `sh limitrelay-linux-x64.run --uninstall`
- **Other ways of installing:** `limitrelay uninstall`, then remove the package with the same tool that installed it.

Your settings in `~/.limitrelay` are kept; delete that folder to remove them too.

## Reporting

A release file that looks wrong or a signature that does not check out is a security problem: report it as [SECURITY.md](SECURITY.md#reporting-a-vulnerability) says.
