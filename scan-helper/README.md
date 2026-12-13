# RetroPaint scan helper (Linux)

A browser may not talk to scanners itself. This small helper lets RetroPaint scan on Linux:
*File > Acquire* and *File > Select Source* use it.

It runs [NAPS2](https://www.naps2.com/download) on the command line (`naps2 console`, also the Flatpak version).
If NAPS2 is not installed, it uses `scanimage` from SANE instead (`sudo apt install sane-utils`).
Most current USB and network scanners work with SANE without a vendor driver if `sane-airscan` and `ipp-usb` are installed.

## Install

You need Python 3, which most Linux systems already have.

```sh
curl -fsSL https://al-nafuur.github.io/retropaint/scan-helper/install.sh | sh
```

Or from a copy of the repository: `sh scan-helper/install.sh`.

The installer:

- copies `retropaint-scan` to `~/.local/bin`;
- adds `~/.local/share/applications/retropaint-scan.desktop`;
- registers the desktop file for `retropaint-scan://` links with `xdg-mime`.

It needs no root rights.

Remove it with `sh install.sh --uninstall`.

## Faster start with a NAPS2 profile

Without a profile, NAPS2 first searches all SANE drivers for the scanner, which takes about 10 seconds before every scan.

If NAPS2 has a profile for the scanner, the helper uses it automatically (`naps2 console -p …`) and the scanner starts almost at once.
Create such a profile once in the NAPS2 window under *Profiles* and choose the scanner there.
The settings in RetroPaint's Acquire dialog (source, colors, resolution, size) take precedence; brightness, contrast and page alignment come from the profile.
The profile file is only read, never changed.

## How it works

1. *File > Acquire* opens `retropaint-scan://start?token=…`, where the token is a random key that RetroPaint keeps in the browser.
2. The browser asks once whether it may open the link. Your desktop then starts the helper.
3. The helper starts a small web server on `127.0.0.1:47815`. RetroPaint asks it for the scanner list, starts the scan and fetches the pages as PNG.
4. The helper stops after 10 minutes without a request.

Chrome also asks once whether RetroPaint may access devices on your local network, because the helper runs on your own computer. Allow it.

## Security

- The server only listens on 127.0.0.1, so other computers cannot reach it.
- It only answers requests that carry the token.
- It only answers these origins: `https://al-nafuur.github.io`, local pages (`http://localhost`, `http://127.0.0.1`), and RetroPaint opened as a file.
- More origins can be allowed with the `RETROPAINT_SCAN_ORIGINS` environment variable (comma-separated).
- Scans are kept in `~/.cache/retropaint-scan` until RetroPaint has fetched them.
- The log is `~/.cache/retropaint-scan/helper.log`.

## Command line

```
retropaint-scan --version    show the version
retropaint-scan --stop       stop a running helper
retropaint-scan --foreground --token=KEY   run in the terminal (for testing)
```
