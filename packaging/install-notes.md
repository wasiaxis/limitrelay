## Install

| Your system | Easiest way | Also |
|-------------|-------------|------|
| **Windows** | download `LimitRelay-Setup-x64.exe` and run it | `irm https://raw.githubusercontent.com/wasiaxis/limitrelay/main/install.ps1 \| iex` · Scoop |
| **Linux, any** | download `limitrelay-linux-x64.run` (or `arm64`), then `sh limitrelay-linux-x64.run` | the macOS installer command |
| **Ubuntu, Debian** | download `limitrelay_VERSION_all.deb`, then `sudo apt install ./limitrelay_VERSION_all.deb` | |
| **Fedora, RHEL** | download `limitrelay-VERSION.noarch.rpm`, then `sudo dnf install ./limitrelay-VERSION.noarch.rpm` | |
| **macOS** | `curl -fsSL https://raw.githubusercontent.com/wasiaxis/limitrelay/main/install.sh \| bash` | `brew tap wasiaxis/tap && brew trust wasiaxis/tap && brew install limitrelay` |

Then run `limitrelay setup`. The Windows setup and the `.run` installers bring their own Node.js; the other ways need Node.js 18 or newer. The Windows setup is not code signed yet, so Windows may warn: choose **More info**, then **Run anyway**. `SHA256SUMS` verifies downloads. Full guide: [README](https://github.com/wasiaxis/limitrelay#install).
