## Install

| Your system | Easiest way | Also |
|-------------|-------------|------|
| **macOS** | `curl -fsSL https://raw.githubusercontent.com/wasiaxis/limitrelay/main/install.sh \| bash` | `brew tap wasiaxis/tap && brew trust wasiaxis/tap && brew install limitrelay` |
| **Windows** | `irm https://raw.githubusercontent.com/wasiaxis/limitrelay/main/install.ps1 \| iex` | Scoop: see the README |
| **Ubuntu, Debian** | download `limitrelay_VERSION_all.deb`, then `sudo apt install ./limitrelay_VERSION_all.deb` | the macOS installer command |
| **Fedora, RHEL** | download `limitrelay-VERSION.noarch.rpm`, then `sudo dnf install ./limitrelay-VERSION.noarch.rpm` | the macOS installer command |

Then run `limitrelay setup`. Node.js 18 or newer is needed. `.tar.gz` and `.zip` are for manual installs; `SHA256SUMS` verifies downloads. Full guide: [README](https://github.com/wasiaxis/limitrelay#install).
