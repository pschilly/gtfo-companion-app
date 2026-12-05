<p align="center">
  <img src="https://cdn.globaltaskforceoverlord.org/GTFO-Logo.png" alt="Global Task Force Overlord Logo" width="140" />
</p>

<h1 align="center">GTFO Companion App</h1>

<p align="center">
  The official Windows desktop companion application for <strong>Global Task Force Overlord (GTFO)</strong> DCS World operations, flight planning, pilot dossiers, and asset deployment.
</p>

---
> **GTFO Membership Required**
>
> This application is built exclusively for members of **Global Task Force Overlord** and **cannot be used without an active GTFO membership**.
>
> Signing in requires a Discord account in the GTFO Discord server holding a verified **Community Member** or **CORE Member** role. Non-members cannot access any features past the login screen.
>
> Interested in flying with us? Visit [globaltaskforceoverlord.org](https://globaltaskforceoverlord.org), browse the [Knowledge Base](https://kb.globaltaskforceoverlord.org), or check the [Member Portal](https://members.globaltaskforceoverlord.org).

## About Global Task Force Overlord (GTFO)

**Global Task Force Overlord (GTFO)** is a structured, realism-focused **DCS World** tactical aviation community. GTFO brings together fixed-wing and rotary-wing aviators across organized operational squadrons for multi-mission dynamic campaigns, structured training syllabi and check-flights, live LSO/RSO recovery grading, and coordinated coalition operations.

---

## What the Companion App Does

- **Your Dossier & Flight Log:** View your GTFO service grade (`G0`–`G11`), XP progression, squadron assignment, qualified/in-training airframes, certifications, awards & ribbon rack, service record, and personal DCSServerBot flight telemetry.
- **Event Calendar & RSVPs:** Browse upcoming Campaign Operations and Training Sorties, RSVP to airframe or support slots (BLUFOR, OPFOR, Game Master, JTAC, ATC, GCI), manage flight callsigns, and receive pre-sortie reminders.
- **Campaigns, Maps & Flight Planner (S2):** Read campaign briefings, lore, intel reports, and AARs; inspect live airbase weather (ATIS/METAR) and warehouse munitions; and build/clone flight plans directly on interactive theater maps.
- **Air Traffic Control (ATC) & DCS Exports:** Install Native DTC / DTC Mod cartridges, merge `.lua` DCS Route Presets, install JF-17 Custom Airspace `.ini` files, and generate/install PDF and per-aircraft PNG kneeboards directly into your local DCS directories.
- **Personnel & Governance (S1):** Browse Squadrons, view the Task Force Leadership org chart and Chain-of-Command Roster with full-page member dossiers, and participate in GTFO Council Elections.
- **Training & Analytics (S3):** Track qualifications in the LMS zone, browse Training Missions & Training Maps, and review the Statistical Analysis Centre including 15-pass LSO Carrier and RSO Airfield grading boards with interactive replays.
- **Asset Manager (S4):** One-click install, update, local scan, and SHA-256 integrity verification for required and optional GTFO liveries and mods.
- **Task Force News & Desktop Integration:** Read official GTFO dispatches, use global search and deep links (`gtfo://`), and stay notified via Windows desktop alerts and the system tray.

## System Requirements

- **Operating System:** Windows 10 or Windows 11 (64-bit)
- **Membership:** Active Discord account with a verified GTFO **Community Member** or **CORE Member** role
- **Simulator:** DCS World installed locally (required for livery/mod deployment, DTC/route/kneeboard installation, and DCS nickname tag verification)
- **Runtime:** Microsoft Edge WebView2 Runtime (pre-installed on Windows 11; automatically downloaded by the installer if missing)

---

## Installation & First-Time Setup

1. **Download the Installer**
   - Go to the **[Latest Release](https://github.com/pschilly/gtfo-companion-app/releases/latest)** page on GitHub.
   - Download the Windows installer file ending in **`-setup.exe`** (for example, `GTFO Companion App_x.x.x_x64-setup.exe`).
   - *Note: Ignore `.sig`, `.zip`, and `latest.json` files — those are used internally by the auto-updater.*

2. **Run the Installer**
   - Double-click the downloaded `-setup.exe` file and follow the installation prompts.
   - **Windows Defender SmartScreen:** If Windows displays *"Windows protected your PC"*, click **More info** and then **Run anyway** to proceed.

3. **Sign In with Discord**
   - Launch **GTFO Companion App** and click **Sign in with Discord**.
   - Authorize the login in your browser; it will automatically redirect back to the app and verify your GTFO **Community Member** or **CORE Member** Discord role.

4. **Confirm Your DCS Folders**
   - On first launch, the **DCS Path Onboarding** wizard will auto-detect your `Saved Games\DCS` (or `DCS.openbeta`) folder and your DCS World installation folder. Verify or browse to the correct paths and save.

5. **Finish Setup**
   - Check **Your Dossier → Overview** to verify your **DCS Nickname Tag** matches your GTFO callsign (use **Fix Tag** if prompted).
   - Open **S4 - Logistics → Asset Manager** (or click **Deploy Required Package(s)** on your Dossier Overview) to install required GTFO liveries and mods.

---

## Updating & Uninstalling

- **Automatic Updates:** The app checks for updates in the background and prompts you when a new release is ready. You can also check manually anytime under **Settings → Updates**.
- **Uninstalling:** Open Windows **Settings → Apps → Installed apps**, find **GTFO Companion App**, and select **Uninstall**. Uninstalling the companion app does not remove your DCS World installation or saved games.

---

## Support & Bug Reports

- **General Help & Questions:** Ask in the GTFO Discord server.
- **Bug Reports & Feature Requests:** Open an issue on **[GitHub Issues](https://github.com/pschilly/gtfo-companion-app/issues)** with your app version (**Settings → About**), steps to reproduce, screenshots, and log files from **Settings → About → Open Logs Folder**.
