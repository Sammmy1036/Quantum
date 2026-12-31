<p align="center">
  <img src="images/quantum-banner.svg" alt="Quantum, a Star Citizen route planner and 3D map" width="820">
</p>

# Quantum

**Star Citizen companion app for Windows** with a live 3D map, route planner, org manager with tools, social hub, contract tracker, live ship and player stats, trade and fleet tools, daily jobs, personal inventory, player goals, player marketplace, friends management, messaging, and patch update information all in one app.

<p align="center">
  <a href="https://quantumsc.org/media/Quantum-Demo.mp4">▶ Watch the demo</a><br><br>
</p>

<table>
  <tr>
    <td><a href="images/3D-Cities.png"><img src="images/3D-Cities.png" width="300"></a></td>
    <td><a href="images/FleetManagement.png"><img src="images/FleetManagement.png" width="300"></a></td>
    <td><a href="images/RoutePlanning.png"><img src="images/RoutePlanning.png" width="300"></a></td>
  </tr>
</table>

> Quantum is not affiliated with or endorsed by Cloud Imperium Games. It never changes game files or memory. It reads `Game.log`, your clipboard and the game's own local telemetry stream (read-only, on this PC only). It types `/showlocation` into chat only when you press F10 or turn on automatic `/showlocation` in Settings. Before typing, it looks at the game window to check the chat box is open, so no letter lands on a key binding; those pictures stay in memory and are never saved or sent. It saves screenshots of the game only for price reports.

> Found a bug or have an idea? Use **Settings → Send a report** (you can attach your `Game.log` to it).

## Download

Get `Quantum.exe` from [Releases](https://github.com/Sammmy1036/Quantum/releases/latest). Windows 10 or 11. Quantum updates itself and only installs releases signed with its release key.

## What it does

| | |
|---|---|
| **Home** | 3D map of Stanton, Pyro and Nyx with 3D cities and stations, drawn with the game's own map symbols. Shows where you are from `/showlocation` and the game log and follows you as you fly, even between `/showlocation`s and through quantum jumps. With game telemetry on, your dot becomes your current ship. Plan multi-stop routes across systems, save Waypoints, and get guided to each stop. Location placards show local time, services and the way to get there with clickable service icons (landing pads, hangars, docking, freight elevators, vehicle services, refinery) for what to expect there. Location placards can also open by themselves, for example once you've landed or left your seat, and close when you leave. **Follow me** zooms right in on you and stays with you as you travel. Every planet and moon's orbit and rotational speeds have been calculated and accurately estimate local times at locations. This is recalibrated after each game update, so places on the surface and local times stay accurate. |
| **Contracts** | Hauling contracts are picked up from the game log and pinned on the map, pickups listed first, with a tracker for each one. Each contract gets its own letter and colour on its pickups and drop-offs, so cargo from different contracts isn't mixed up, and clicking a stop in the route opens its contract. Mixed cargo is named (for example Pressurized Ice & Processed Food), and a pickup the game counts as only partly loaded is marked. Gaps in mission text, like a bounty's target and location, are filled in. |
| **Onyx Facilities** | Find your way to any Onyx facility in the game. |
| **Ships** | Every vehicle and component with stats read from the game files, paints for each generation, and where to buy them, sorted by cheapest or closest to you. **Components** lists every kind of part with its main numbers: click a heading to sort, select up to three to compare them side by side, and fit one to your ship from there. **My Fleet** keeps your ships with up to 5 loadouts each. **Recommended loadouts** suggest parts for what each ship is built for: combat ships get Combat, Stealth, Travel and All-Rounder builds, mining ships get Max Power, Control, Purity and Crew Split (with a rock-type pick), and salvage ships get Fast Scrape, Wide Scrape and Max Yield, each scored against the stock ship. **Compare** shows only what's different between two ships. **Upgrades (CCU)** finds the cheapest upgrade chain from the ship you have to the one you want, or points you to The Impound when none is on sale. |
| **Gear** | Weapons, armor, clothing, gadgets and attachments as picture cards, with every paint or color of an item on one card and on its page. **Where to find it** covers loot (Contested Zones, bunkers, Distribution Centres, wrecks) and the nearest places to go. Fit attachments to each weapon, compare any two items, and save your own gear loadouts for each kind of job, synced with your Quantum account so they're on every PC. |
| **Consumables** | Food, drinks, medical items and keys (cryptokeys, hacking chips and keycards), with what each one does and where to buy it. |
| **Industry** | Mining, salvage, refining and crafting in one place. **Overview:** what to do next, and a production line that follows every material you have or need from Find to Extract, Refine, Craft and Sell. **Mining:** will a rock crack with your own ship's lasers and modules (with a gadget suggestion and the best loadout for that rock), a signature lookup, where each ore is found, what pays best right now, and a rock log. Click any resource for its prices, where to find it (each place one click from your route) and the blueprints that use it. **Salvage:** what a run is worth, your salvage ships and wreck sites other players have reported. **Refinery:** your refinery orders counted down, and whether to refine or sell. **Blueprints:** every blueprint, what it takes and where to get it (mark the ones you've obtained). **Crafting:** a planner that checks a queue of blueprints against what you and your org have, and what's worth crafting to sell. **Earnings:** what your operations made. Synced with your Quantum account. |
| **Trade** | Commodity prices, where mined resources are found, and ranked trade routes for your ship and budget, using UEX and Quantum's own fresh reports (prices under a day old only). **Commodities** shows the best place to buy and sell each one, as cards or a table. **Trade routes** ranks runs in a table by profit, profit per hour or trip time. **Planned runs** tracks each run from Planned to Sold. You can also see a 3D **load plan** of how your cargo fits your ship's grids (for hauling contracts too), and set **price alerts** on any commodity. |
| **Data** | The datarunner section to report terminal prices to UEX & Quantum which is data used by both the UEX and Quantum community. Become the top datarunner with leaderboard and jobs to determine what would benefit the community the most at job review. |
| **Missions** | Who hands out contracts, the factions behind them and what each offers. Your factions and the best work for you right now come first, then every employer grouped by kind of work (hauling, mercenary work, bounties, salvage and more), or all of them in one list you can sort. Each employer has a dossier with its contracts, real rank names for each reputation track, history and perks. The **Rep Tracker** lets you set your current rank with each employer, then counts rep from the contracts you complete (and estimates losses from failed ones), synced with your Quantum account. **Jobs** gives you daily goals for every role (hauling, deliveries, bounties, mercenary work, salvage, mining, refueling, trading) and weekly missions that mix several roles, counted from the contracts you complete and your aUEC earnings. Pick a preferred role and your weekly missions are built around it. **Recent payouts** shows what each payout counted for, and why. Pin up to 3 jobs to the map, earn Job Points and Bronze to Diamond badges for your profile. |
| **Market** | Buy and sell items and services with other players, **aUEC only**. Rate each other after a trade and see anyone's rating and trust badges. Optional escrow for trades of 1,000,000 aUEC or more. Price alerts for gear, weapons and items. **Services** shows medics, tow pilots, refuelers, escorts, taxis and rental companies who are on duty on your server right now. Pick one, agree to their price and terms, and follow the call on one screen: both of you on the live map, the next step as a big button, quick messages and the arrival time. Go down in game and Quantum offers a medic with the details filled in. |
| **Social** | Friends, messages and online status. Right-click a friend to open their profile, message them, see their ships and more. The **Friend Map** shows friends and org mates who share their location, on the map. |
| **Org** | Your org's members, ranks with icons, banner, an About page with formatting, calendar, events with crew seats, and invites. **Rank requirements:** leaders choose what each rank takes (contracts of a role, aUEC earned, days in the org, bank contributions, events, training and more), Quantum tracks each member's progress as they play, and leaders promote whoever is ready. Add your own entries to the calendar too, with a place on the map and a reminder. Your calendar follows you to any PC. **Fleet** shows members' ships, fleets and loans, and who's online in what. **Bank & Stores** keeps the org's aUEC, items, goals and Wikelo orders, who contributed what, a full history and permissions. **Squads** shows your squad mates' live stats (health, shields, hull, fuel, ship, location and more) as rings, bars, tiles or compact cards, and on the map. Orgs verified with RSI are listed in Find orgs and link to their RSI page. |
| **Patch Hub** | Dedicated section for ongoing and upcoming events in Star Citizen, along with patch notes, new ships, gear, twitch drops, with links to official RSI information where the data was obtained. |
| **Cart** | Put anything you want to buy in one cart, and Quantum plans the fewest stops to buy it all. Click an item to open its page. Heart any ship, part or gear to add it to your **wish list** (synced with your account), then send it to the Cart in one click. Items you can only loot or craft get **Add to wish list** instead of Add to cart, so you can keep track of them. |
| **Inventory** | Everything you own in one place: items, gear, consumables, commodities and ships, and where you keep them. Set **My usual place** so new items default to it, and count things whose SCU you don't know (like Degnous Root) in pieces, cSCU or µSCU. Ships in My Fleet are listed for you, valued at their aUEC price where known. What you mark purchased in the Cart and commodities you buy on a trade run are added for you (ships go to My Fleet too). Move items to and from your org's stores in one click. **Goals** track anything you're working towards: items with pictures, aUEC or a count. Mining goals show progress in SCU, where to mine the ore and add it to your route. **Refinery** keeps your refinery orders with a countdown, tells you when one is ready and routes you back to collect it; collected output goes into your inventory. **Wikelo** lists Wikelo's orders, what he wants and what he gives, so you can track the ones you're after. All synced with your Quantum account. |
| **Profile** | An overview and profile cards you arrange yourself, with your fleet, loadouts, orgs, listings, ratings, job badges and datarunner stats, and an account overview, with control over what others see. Right-click your picture to set your status, open your profile or sign out. Click a name on the leaderboard to open their profile. |

<table>
  <tr>
    <td><a href="images/Vehicles.png"><img src="images/Vehicles.png" width="300"></a></td>
    <td><a href="images/Vehicles2.png"><img src="images/Vehicles2.png" width="300"></a></td>
    <td><a href="images/Gear.png"><img src="images/Gear.png" width="300"></a></td>
  </tr>
  <tr>
    <td><a href="images/CCU.png"><img src="images/CCU.png" width="300"></a></td>
    <td><a href="images/Attachments.png"><img src="images/Attachments.png" width="300"></a></td>
    <td><a href="images/Blueprints.png"><img src="images/Blueprints.png" width="300"></a></td>
  </tr>
  <tr>
    <td><a href="images/TradeRoutes.png"><img src="images/TradeRoutes.png" width="300"></a></td>
    <td><a href="images/Commodities.png"><img src="images/Commodities.png" width="300"></a></td>
    <td><a href="images/Wishlists.png"><img src="images/Wishlists.png" width="300"></a></td>
  </tr>
</table>

## Live game info

**Game telemetry** is on by default (**Settings → Game telemetry**). Star Citizen streams your ship's and character's state on your own PC, and Quantum only listens to it. It adds:

- **Player Stats bar:** health, satiety, hydration, oxygen, body and outside temperature, heart rate and your aUEC balance with how much it's gone up or down today (kept through a crash or restart), on any edge of the window and on every page. Drag the items to reorder them.
- **Ship card on the map:** speed, fuel, shields, hull, warning lights and NAV/SCM mode.
- **Live position on planets and moons:** between your `/showlocation`s, the map works out where you are from your heading, speed and altitude, so your dot keeps moving as you fly through a planet's or moon's atmosphere instead of waiting for the next reading. It does the same during quantum jumps. Every new `/showlocation` puts it back on your exact spot.
- **Alerts** the moment you're downed, killed or respawn, and a warning when a possible threat shows up near you.
- **Where you died:** when you're downed or killed, the map marks the spot with a skull. It comes from the `/showlocation` Quantum types for you (it waits out the screen going dark while you're downed), or, if that can't get through, from where Quantum already knew you were, shown as "about here" with how far off it could be. If Quantum can't place you to within 2 km, it leaves no marker rather than a wrong one. Clear it from the status line.

The game's telemetry isn't documented by CIG and can change with any patch. If it's off or unavailable, everything still works from `Game.log` and `/showlocation`.

## Overlays

- **Location clock:** when you land or spawn in a city, it shows the city's name and local time; at a station or gateway, just its name. Choose how long it stays, where it sits and how big it is.
- **Death notice:** off by default. Turn it on to show who killed you (from `Game.log`), and if you like the ship they were flying, for 5 to 30 seconds after you die. Choose the big look, a simple "Name killed you" line or a kill-feed strip, and set its position, size, colour and opacity under **Settings → Death Notice Overlay**.
- **Navigation Guide:** an arrow, compass or heading tape pointing to your next stop, with that stop's icon. It shows only while you're flying in a planet's or moon's atmosphere, or low over a moon that has none, and fades out during quantum jumps. Drag it anywhere (it snaps to the centre), and set its look, colour and size under **Settings → Game telemetry**.

## Staying safe

Every location placard has a **Risk Assessment** and, on planets and moons, **Atmospheric Conditions**, so you know what you're flying into before you land.

- **Risk Assessment:** **High** (red) at known piracy spots, **Moderate** (orange) where player killing is allowed, **Low** (green) in armistice zones. A place that players report enough piracy at becomes a known piracy spot by itself.
- **Piracy reports:** got pirated? Open the place's piracy record from its card and press **Report an encounter**: the pirate's name and ship, how many there were, whether they were hidden, what they demanded, what was stolen and what it was worth, and your server region (US, EU, Australia or Asia). The time is filled in for you. Each place keeps a record of what's been reported there, with the latest reports beside it. Pirate names build a **known-pirate database** you can click through, and you can withdraw your own reports.
- **Piracy warnings:** when pirates are reported in the last hour at a stop in your route or contracts, Quantum warns you in the app and on that place's card, with which server region it was on.
- **Breathability:** planet, moon and placards show whether you can take your helmet off: **Good** (green), **Low Oxygen** or **OK** (orange), or **Bad** (red). It comes from players' own readings in game through the Quantum server, and only shows once enough of them agree (or the Quantum team confirms it).

Sending piracy reports and breathability readings needs a Quantum account, like everything else shared with the community server.

## Getting set up

1. **Create a free Quantum account** at [quantumsc.org](https://quantumsc.org/account/signup) and confirm your email. You choose your **username** at sign-up. It's your one name everywhere in Quantum and it's permanent. Then sign in from the app by clicking the picture at the top of the left bar.
2. **Add your UEX keys** (needed for Trade, Ships, backups and datarunning): in [UEX](https://uexcorp.space/api/apps), create an app and copy its **Bearer Token**. Paste it under **Profile → Linked accounts**. To report prices, also add your **UEX Secret Key** from your UEX profile.

The map, routes, contracts, gear, blueprints, telemetry and overlays work without any account. **Sending anything to Quantum's community server** (price reports, pictures, station positions, alignments, jobs, messages, listings, org changes, rock and wreck reports) **needs a Quantum account with your UEX name linked.** 

## In game

| Key | What it does |
|---|---|
| **F9** | Show or hide Quantum over the game |
| **F10** | Types `/showlocation` so the map knows exactly where you are |
| **Screenshot key** | Screenshots a kiosk for a price report (set it in Settings) |
| **Anti-AFK key** | Optional, off by default. Turns Anti-AFK on or off: every 1 to 4 minutes it sends a 1-pixel mouse nudge (or F13, a key the game doesn't use). Set it up in **Settings → Hotkeys**. Use it at your own discretion. |

All keys can be changed in **Settings**. If Star Citizen runs as administrator, Quantum must too (Settings has a button for it). When the game isn't running, the **Start Launcher** button beside the status line opens the RSI Launcher (you can hide it in Settings). It's on Home and the other pages with a side panel.

## Make it yours

- **Button style:** pick Classic, HUD Chamfer (the default), RSI Launcher Outline, Angled or Bracketed Glass, with a preview of each, in **Settings**.
- **Title bar:** Quantum uses its own microTech HUD title bar. Settings can switch it back to the normal Windows one.
- **Cards per row:** show 3, 4, 5 or 6 cards in a row on the pages with cards. Narrower windows show fewer.
- **Rail order:** drag the left rail's sections into any order.
- **3D city weather:** snow, rain, haze and dust are off by default and can be turned on in Settings.
- **Map controls:** choose what each mouse button does on the map, and whether scrolling zooms in on the cursor or on you, with speeds and inverts, under **Settings → Map controls**.

## Social, Market and Orgs

These need a Quantum account.

- **Profiles:** click anyone's name in Social, the Market or an org to see their profile. Choose who can see yours (everyone, friends or only you) and what it shows under **Profile → Profile privacy**.
- **Friend Map:** your location is shared only when you turn it on, and only with friends and org mates.
- **Market:** listings are **aUEC only**. Real-money trades break Star Citizen's Terms of Service and get listings taken down. Quantum doesn't take part in trades. Escrow agents are volunteer players, and the escrow fee goes to them. After a trade, both sides can leave a rating and a review; the **Standing** tab shows how others see you. Report a listing with the ⚑ button.
- **Services:** you're listed only while you're on duty and Star Citizen is running. Payment is in game, in **aUEC only**, and Quantum doesn't take part in it. When a job is done the provider sends an itemized bill, and it closes for both when Quantum sees the exact amount arrive in the provider's aUEC balance (game telemetry), or when they confirm it. Your balance itself is never sent, only that the bill was paid. Unpaid bills and services that weren't provided can be reported. The other side has 48 hours to answer, a moderator decides when you disagree, and one that counts pauses **Services** for that account. Both sides can rate each other afterwards.
- **Orgs:** anyone can create an org. To be listed in Find orgs, an org must be **verified with RSI**: use your RSI org's SID as the tag, put the code Quantum gives you on your RSI org page, then press **Check now**. You can set an org to Private in its Settings. The About page takes plain text or simple HTML (headings, lists, colours, pictures); scripts and anything unsafe are removed, and links and pictures from any site are for verified orgs only.

## Community server rules

Quantum's code is free to use, change and share under the MIT License. The community server at quantumsc.org is a separate free service, and the MIT License gives no right to use it. Its [Terms of Use](https://quantumsc.org/terms) and the **"The Quantum community server"** section of the [LICENSE](LICENSE.txt) say:

- **Official releases only.** Only unmodified releases from this repo's [Releases](https://github.com/Sammmy1036/Quantum/releases) may connect. If you build your own version, point it at your own server with the `community_url` setting, or set `"community_url": "off"`.
- **Account required.** Sending anything to the server needs a Quantum account with your UEX name linked. One person, one account.
- **No scraping or automated access** without written permission.
- **Enforcement.** The server checks which build of Quantum is connecting. Builds and accounts that break these rules can be refused, suspended or banned.

## Backups

With a UEX Bearer Token, Quantum backs up your fleet, loadouts, waypoints, trade routes, mapped stations, your Cart and your settings (never your keys or sign-ins) automatically. The backup is locked with your token on your PC, so nobody else can read it, not even the server. On a new PC, enter the same token and everything comes back. Your wish list, calendar, gear loadouts, inventory, goals, refinery orders, reputation, blueprint progress, jobs and session stats are kept with your Quantum account, so they follow you too.

## Privacy

Quantum keeps your keys and data on your PC unless you choose otherwise, and the server keeps only what's needed for the features you use. A few things are worth knowing:

- **Which build you're using.** The app sends its version and a fingerprint of the program with its server requests and map data downloads, so the server can tell official releases from modified copies. It identifies the program, never you or your PC.
- **Game telemetry** is read on your PC only. While you're signed in, your session stats and aUEC balance changes are synced with your account so Jobs can count them and your stats survive updates and new PCs. Contracts `Game.log` says you completed are sent too (their name, type and employer), so they count even when no payout was seen. The payouts Jobs counted are kept for about 13 months. Signed out, it all stays on your PC.
- **Org rank requirements:** if your org uses them, its leaders see how far along you are as totals (such as 7 of 10 contracts), never your individual payouts.
- **Your location** goes to the server only while you share it on the Friend Map, with your orgs or squad, or when you send a service request.
- **Service requests** send your in-game name, server, planet, ship and what you fill in (for a medic, also who attacked you). The provider sees your exact spot and in-game name only after accepting. The spot is kept in memory only and forgotten when the job ends. While a provider is on their way, the client sees where they are too, unless the provider turns that off. The rest of the details are deleted 30 days later.
- **Price report screenshots** are kept for **14 days** so reports can be reviewed, then deleted.
- **Bug reports** can carry your `Game.log`, only if you tick the box to attach it. The server checks it's a Star Citizen log, keeps it for the team for **60 days**, then deletes it.
- **Emails** the server sends you are logged (address, subject, whether it was delivered, and a copy with every sign-in link removed) for **30 days**. Emails with the moderation team are kept for up to a year.

The full details are in the [privacy policy](https://quantumsc.org/privacy) and the [Terms of Use](https://quantumsc.org/terms). You can download or delete everything your account holds from [your account page](https://quantumsc.org/account?tab=security). To run Quantum without any community features, use **Settings → Disable community features**.

## Credits

- **[UEX Corp](https://uexcorp.space):** prices, trade data, vehicles, items and the datarunner program
- **[Star Citizen Wiki](https://starcitizen.tools)** and its **[API](https://api.star-citizen.wiki):** ships, gear, blueprints, missions, Wikelo's orders, upgrade prices and pictures
- **[Valalol / Star-Citizen-Navigation](https://github.com/Valalol/Star-Citizen-Navigation)** and **[starnav](https://crates.io/crates/starnav):** navigation data
- **[unp4k](https://github.com/dolkensp/unp4k):** game-file extraction for ship, component, gear, contract, map symbol and Onyx Facility data
- **Quantum datarunners:** the prices, station positions and pictures they share

Quantum's code is under the [MIT License](LICENSE.txt), which also lists third-party code and data and the rules for the community server. See [Releases](https://github.com/Sammmy1036/Quantum/releases) for what's new in each version.

Star Citizen®, Roberts Space Industries® and Cloud Imperium® are registered trademarks of Cloud Imperium Rights LLC. microTech is a fictional in-game company; its name is used in the spirit of the game.
