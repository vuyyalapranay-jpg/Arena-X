# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: phase6-online-multiplayer.spec.ts >> ARENA X — Phase 6 Online Multiplayer & Netplay >> Public Room Discovery, Character Sync & Dual-Player Real-Time Combat
- Location: tests\phase6-online-multiplayer.spec.ts:15:3

# Error details

```
Error: expect(locator).toContainText(expected) failed

Locator: locator('.room-name-display')
Expected substring: "Championship Dojo"
Timeout: 8000ms
Error: element(s) not found

Call log:
  - Expect "toContainText" locator('.room-name-display') with timeout 8000ms
  - waiting for locator('.room-name-display')

```

```yaml
- banner:
  - button "BACK":
    - img
    - text: BACK
  - img
  - text: "NETPLAY 2.5D FIGHTER TAG:"
  - textbox "Your Tag": KaiMaster
  - img
  - text: DISCONNECTED
- img
- text: Network connection error
- button "×"
- heading "HOST PUBLIC ARENA" [level=2]
- text: ROOM NAME
- textbox "e.g. Neo-Tokyo Dojo": Championship Dojo
- text: LOBBY VISIBILITY
- button "PUBLIC":
  - img
  - text: PUBLIC
- button "PRIVATE":
  - img
  - text: PRIVATE
- text: Public rooms appear in the lobby browser for any challenger to join. OPTIONAL PASSWORD
- textbox "Leave blank for open access"
- button "CANCEL"
- button "CREATE & ENTER LOBBY"
```

# Test source

```ts
  1   | // tests/phase6-online-multiplayer.spec.ts
  2   | // COMPREHENSIVE DUAL-BROWSER MULTIPLAYER VERIFICATION SUITE FOR ARENA X
  3   | 
  4   | import { test, expect } from '@playwright/test';
  5   | import * as fs from 'fs';
  6   | import * as path from 'path';
  7   | 
  8   | test.describe('ARENA X — Phase 6 Online Multiplayer & Netplay', () => {
  9   |   const screenshotDir = path.resolve('test-results/multiplayer-screenshots');
  10  | 
  11  |   test.beforeAll(() => {
  12  |     fs.mkdirSync(screenshotDir, { recursive: true });
  13  |   });
  14  | 
  15  |   test('Public Room Discovery, Character Sync & Dual-Player Real-Time Combat', async ({ browser }, testInfo) => {
  16  |     const projectName = testInfo.project.name.toLowerCase().replace(/\s+/g, '-');
  17  | 
  18  |     // 1. Create two independent browser contexts (Client 1 & Client 2)
  19  |     const context1 = await browser.newContext();
  20  |     const context2 = await browser.newContext();
  21  | 
  22  |     const page1 = await context1.newPage();
  23  |     const page2 = await context2.newPage();
  24  | 
  25  |     // 2. Client 1 navigates to Online Play
  26  |     await page1.goto('/', { waitUntil: 'domcontentloaded' });
  27  |     await page1.waitForTimeout(600);
  28  | 
  29  |     const onlineBtn1 = page1.locator('.online-menu-btn');
  30  |     await expect(onlineBtn1).toBeVisible();
  31  |     await onlineBtn1.click();
  32  |     await page1.waitForTimeout(500);
  33  | 
  34  |     // Save screenshot of Online Play Menu (2XKO style)
  35  |     const menuPath = path.join(screenshotDir, `${projectName}-1-online-menu.png`);
  36  |     await page1.screenshot({ path: menuPath });
  37  |     console.log(`Saved screenshot: ${menuPath}`);
  38  | 
  39  |     // Set Fighter Tag for P1
  40  |     const tagInput1 = page1.locator('.player-name-input');
  41  |     await tagInput1.fill('KaiMaster');
  42  | 
  43  |     // Client 1 creates a Public Room
  44  |     const createRoomBtn = page1.getByRole('button', { name: /CREATE ROOM/i });
  45  |     await createRoomBtn.click();
  46  |     await page1.waitForTimeout(300);
  47  | 
  48  |     const roomNameInput = page1.locator('.text-input').first();
  49  |     await roomNameInput.fill('Championship Dojo');
  50  | 
  51  |     const submitCreateBtn = page1.locator('.submit-form-btn');
  52  |     await submitCreateBtn.click();
  53  |     await page1.waitForTimeout(1000);
  54  | 
  55  |     // Client 1 is now in Lobby
  56  |     const lobbyTitle1 = page1.locator('.room-name-display');
> 57  |     await expect(lobbyTitle1).toContainText('Championship Dojo');
      |                               ^ Error: expect(locator).toContainText(expected) failed
  58  | 
  59  |     // Capture Lobby Room Code
  60  |     const roomCodeElement = page1.locator('.room-code-badge strong');
  61  |     const roomCode = await roomCodeElement.innerText();
  62  |     console.log(`Created Room Code: ${roomCode}`);
  63  | 
  64  |     // 3. Client 2 navigates to Public Rooms browser
  65  |     await page2.goto('/', { waitUntil: 'domcontentloaded' });
  66  |     await page2.waitForTimeout(600);
  67  | 
  68  |     const onlineBtn2 = page2.locator('.online-menu-btn');
  69  |     await onlineBtn2.click();
  70  |     await page2.waitForTimeout(500);
  71  | 
  72  |     const tagInput2 = page2.locator('.player-name-input');
  73  |     await tagInput2.fill('ShadowKing');
  74  | 
  75  |     const publicRoomsBtn = page2.getByRole('button', { name: /PUBLIC ROOMS/i });
  76  |     await publicRoomsBtn.click();
  77  |     await page2.waitForTimeout(1000);
  78  | 
  79  |     // Save screenshot of Public Rooms Browser
  80  |     const browserPath = path.join(screenshotDir, `${projectName}-2-public-rooms-browser.png`);
  81  |     await page2.screenshot({ path: browserPath });
  82  |     console.log(`Saved screenshot: ${browserPath}`);
  83  | 
  84  |     // Client 2 verifies the specific room by its unique roomCode is listed and joins
  85  |     const roomCard = page2.locator('.room-card', { hasText: roomCode });
  86  |     await expect(roomCard).toBeVisible();
  87  | 
  88  |     const joinBtn = roomCard.locator('.join-room-btn');
  89  |     await joinBtn.click();
  90  |     await page2.waitForTimeout(1000);
  91  | 
  92  |     // 4. Verify Dual-Lobby Synchronization
  93  |     // Both players should see both P1 and P2 in the lobby
  94  |     const p1NameInP2Lobby = page2.locator('.p1-panel .fighter-slot-name');
  95  |     await expect(p1NameInP2Lobby).toContainText('KaiMaster');
  96  | 
  97  |     const p2NameInP1Lobby = page1.locator('.p2-panel .fighter-slot-name');
  98  |     await expect(p2NameInP1Lobby).toContainText('ShadowKing');
  99  | 
  100 |     // Save screenshot of Split-Screen Lobby (Under Night In-Birth style)
  101 |     const lobbyPath = path.join(screenshotDir, `${projectName}-3-split-screen-lobby.png`);
  102 |     await page1.screenshot({ path: lobbyPath });
  103 |     console.log(`Saved screenshot: ${lobbyPath}`);
  104 | 
  105 |     // 5. Character Selection Synchronization
  106 |     // P2 clicks SHADOW
  107 |     const shadowChoiceBtn = page2.locator('.p2-panel .char-choice-btn', { hasText: 'SHADOW' });
  108 |     if (await shadowChoiceBtn.isVisible()) {
  109 |       await shadowChoiceBtn.click();
  110 |       await page2.waitForTimeout(300);
  111 |     }
  112 | 
  113 |     // 6. Both Players Ready Up
  114 |     const readyBtn1 = page1.locator('.lobby-ready-toggle-btn');
  115 |     await readyBtn1.click();
  116 |     await page1.waitForTimeout(300);
  117 | 
  118 |     const readyBtn2 = page2.locator('.lobby-ready-toggle-btn');
  119 |     await readyBtn2.click();
  120 |     await page2.waitForTimeout(500);
  121 | 
  122 |     // Host (P1) verifies START MATCH is enabled
  123 |     const startMatchBtn = page1.locator('.lobby-start-match-btn');
  124 |     await expect(startMatchBtn).toBeEnabled();
  125 | 
  126 |     // Host starts online match
  127 |     await startMatchBtn.click();
  128 |     await page1.waitForTimeout(2000);
  129 |     await page2.waitForTimeout(2000);
  130 | 
  131 |     // 7. Verify In-Game Synchronization on Both Devices
  132 |     const netplayBanner1 = page1.locator('div', { hasText: /NETPLAY:/i }).first();
  133 |     await expect(netplayBanner1).toBeVisible();
  134 | 
  135 |     const netplayBanner2 = page2.locator('div', { hasText: /NETPLAY:/i }).first();
  136 |     await expect(netplayBanner2).toBeVisible();
  137 | 
  138 |     // Save screenshot of real-time combat for Client 1 & Client 2
  139 |     const p1FightPath = path.join(screenshotDir, `${projectName}-4-client1-ingame-fight.png`);
  140 |     await page1.screenshot({ path: p1FightPath });
  141 |     console.log(`Saved screenshot: ${p1FightPath}`);
  142 | 
  143 |     const p2FightPath = path.join(screenshotDir, `${projectName}-5-client2-ingame-fight.png`);
  144 |     await page2.screenshot({ path: p2FightPath });
  145 |     console.log(`Saved screenshot: ${p2FightPath}`);
  146 | 
  147 |     // 8. Test Combat Input & Damage Synchronization Across Network
  148 |     // Player 1 walks forward and punches Player 2
  149 |     await page1.keyboard.down('KeyD');
  150 |     await page1.waitForTimeout(600);
  151 |     await page1.keyboard.up('KeyD');
  152 | 
  153 |     // P1 Light Punch
  154 |     await page1.keyboard.press('KeyJ');
  155 |     await page1.waitForTimeout(400);
  156 | 
  157 |     // Verify Player 2 received the hit across the WebSocket network
```