# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: phase6-online-multiplayer.spec.ts >> ARENA X — Phase 6 Online Multiplayer & Netplay >> Quick Matchmaking Pairs Two Waiting Challengers Automatically
- Location: tests\phase6-online-multiplayer.spec.ts:233:3

# Error details

```
Error: expect(locator).toBeVisible() failed

Locator: locator('.radar-circle, .multiplayer-lobby-view')
Expected: visible
Timeout: 8000ms
Error: element(s) not found

Call log:
  - Expect "toBeVisible" locator('.radar-circle, .multiplayer-lobby-view') with timeout 8000ms
  - waiting for locator('.radar-circle, .multiplayer-lobby-view')

```

```yaml
- banner:
  - button "MAIN MENU":
    - img
    - text: MAIN MENU
  - img
  - text: "NETPLAY 2.5D FIGHTER TAG:"
  - textbox "Your Tag": Fighter_216
  - img
  - text: DISCONNECTED
- img
- text: Network connection error
- button "×"
- heading "ONLINE COMBAT" [level=1]
- paragraph: Authoritative 60Hz 2.5D combat over real-time WebSockets
- button "QUICK MATCH Jump instantly into combat against open challenger":
  - img
  - text: QUICK MATCH Jump instantly into combat against open challenger
- button "PUBLIC ROOMS Browse and join active lobbies hosted by other players":
  - img
  - text: PUBLIC ROOMS Browse and join active lobbies hosted by other players
- button "CREATE ROOM Host a custom public or private combat lobby":
  - img
  - text: CREATE ROOM Host a custom public or private combat lobby
- button "JOIN BY CODE Connect directly to a private room via AX-XXXX code":
  - img
  - text: JOIN BY CODE Connect directly to a private room via AX-XXXX code
- button "PRIVATE DUEL Unlisted lobby with invite link & optional password":
  - img
  - text: PRIVATE DUEL Unlisted lobby with invite link & optional password
- complementary "Netplay Telemetry and Challenger Dossier":
  - text: NETPLAY TELEMETRY WS :2567
  - img "Kai"
  - text: ACTIVE CHALLENGER
  - strong: Fighter_216
  - text: BRONZE • 100 RP Kai · ALL ROUNDER 60Hz SIM TICK 30Hz SNAPSHOT 15s RECONNECT AX-CODE INVITES RANKED NETPLAY POOL
  - img "Kai"
  - strong: KAI
  - text: Radiant Energy
  - img "Shadow"
  - strong: SHADOW
  - text: Dark Void
  - paragraph: Host rooms appear in Public Rooms, or generate an unlisted AX-XXXX invite link for private 1v1 sets.
```

# Test source

```ts
  152 | 
  153 |     // P1 Light Punch
  154 |     await page1.keyboard.press('KeyJ');
  155 |     await page1.waitForTimeout(400);
  156 | 
  157 |     // Verify Player 2 received the hit across the WebSocket network
  158 |     const p2HealthCheck = await page2.evaluate(() => {
  159 |       // @ts-ignore
  160 |       const engine = window.__ARENA_X_ENGINE__;
  161 |       return engine ? engine.fighterP2.currentHealth : null;
  162 |     });
  163 | 
  164 |     console.log(`Player 2 health after P1 network punch: ${p2HealthCheck}`);
  165 |     expect(p2HealthCheck).toBeLessThanOrEqual(100);
  166 | 
  167 |     // Clean up contexts
  168 |     await context1.close();
  169 |     await context2.close();
  170 |   });
  171 | 
  172 |   test('Private Room Creation, Code Joining & Privacy Protection', async ({ browser }, testInfo) => {
  173 |     const projectName = testInfo.project.name.toLowerCase().replace(/\s+/g, '-');
  174 | 
  175 |     const context1 = await browser.newContext();
  176 |     const context2 = await browser.newContext();
  177 | 
  178 |     const page1 = await context1.newPage();
  179 |     const page2 = await context2.newPage();
  180 | 
  181 |     // Client 1 creates a Private Duel
  182 |     await page1.goto('/', { waitUntil: 'domcontentloaded' });
  183 |     await page1.locator('.online-menu-btn').click();
  184 |     await page1.waitForTimeout(400);
  185 | 
  186 |     const privateDuelBtn = page1.getByRole('button', { name: /PRIVATE DUEL/i });
  187 |     await privateDuelBtn.click();
  188 |     await page1.waitForTimeout(300);
  189 | 
  190 |     await page1.locator('.submit-form-btn').click();
  191 |     await page1.waitForTimeout(1000);
  192 | 
  193 |     // Extract generated 6-digit code
  194 |     const privateCode = await page1.locator('.room-code-badge strong').innerText();
  195 |     console.log(`Generated Private Room Code: ${privateCode}`);
  196 |     expect(privateCode).toMatch(/^AX-[A-Z0-9]{4}$/);
  197 | 
  198 |     // Client 2 verifies Private Room is NOT in Public Browser
  199 |     await page2.goto('/', { waitUntil: 'domcontentloaded' });
  200 |     await page2.locator('.online-menu-btn').click();
  201 |     await page2.waitForTimeout(400);
  202 | 
  203 |     await page2.getByRole('button', { name: /PUBLIC ROOMS/i }).click();
  204 |     await page2.waitForTimeout(800);
  205 | 
  206 |     const privateCardInPublic = page2.locator('.room-card', { hasText: privateCode });
  207 |     await expect(privateCardInPublic).toHaveCount(0); // Must be hidden from public view!
  208 | 
  209 |     // Client 2 joins using the Invitation Code
  210 |     await page2.locator('.online-back-btn').click();
  211 |     await page2.waitForTimeout(300);
  212 | 
  213 |     await page2.getByRole('button', { name: /JOIN BY CODE/i }).click();
  214 |     await page2.waitForTimeout(300);
  215 | 
  216 |     await page2.locator('.code-input').fill(privateCode);
  217 |     await page2.locator('.submit-form-btn').click();
  218 |     await page2.waitForTimeout(1000);
  219 | 
  220 |     // Client 2 successfully joins the Private Room Lobby
  221 |     const lobbyTitle2 = page2.locator('.room-code-badge strong');
  222 |     await expect(lobbyTitle2).toHaveText(privateCode);
  223 | 
  224 |     // Capture Private Room Lobby Screenshot
  225 |     const privateLobbyPath = path.join(screenshotDir, `${projectName}-6-private-room-lobby.png`);
  226 |     await page2.screenshot({ path: privateLobbyPath });
  227 |     console.log(`Saved screenshot: ${privateLobbyPath}`);
  228 | 
  229 |     await context1.close();
  230 |     await context2.close();
  231 |   });
  232 | 
  233 |   test('Quick Matchmaking Pairs Two Waiting Challengers Automatically', async ({ browser }, testInfo) => {
  234 |     const projectName = testInfo.project.name.toLowerCase().replace(/\s+/g, '-');
  235 | 
  236 |     const context1 = await browser.newContext();
  237 |     const context2 = await browser.newContext();
  238 | 
  239 |     const page1 = await context1.newPage();
  240 |     const page2 = await context2.newPage();
  241 | 
  242 |     // Client 1 clicks Quick Match
  243 |     await page1.goto('/', { waitUntil: 'domcontentloaded' });
  244 |     await page1.locator('.online-menu-btn').click();
  245 |     await page1.waitForTimeout(400);
  246 | 
  247 |     await page1.locator('.quick-match-btn').click();
  248 |     await page1.waitForTimeout(800);
  249 | 
  250 |     // Verify Matchmaking Radar is searching or paired into lobby
  251 |     const searchOrLobby = page1.locator('.radar-circle, .multiplayer-lobby-view');
> 252 |     await expect(searchOrLobby).toBeVisible();
      |                                 ^ Error: expect(locator).toBeVisible() failed
  253 | 
  254 |     const qmSearchPath = path.join(screenshotDir, `${projectName}-7-quick-match-searching.png`);
  255 |     await page1.screenshot({ path: qmSearchPath });
  256 |     console.log(`Saved screenshot: ${qmSearchPath}`);
  257 | 
  258 |     // Client 2 clicks Quick Match
  259 |     await page2.goto('/', { waitUntil: 'domcontentloaded' });
  260 |     await page2.locator('.online-menu-btn').click();
  261 |     await page2.waitForTimeout(400);
  262 | 
  263 |     const qmBtn2 = page2.locator('.quick-match-btn');
  264 |     await expect(qmBtn2).toBeVisible({ timeout: 10000 });
  265 |     await qmBtn2.click();
  266 | 
  267 |     // Both players should automatically be paired into the lobby!
  268 |     await expect(page1.locator('.multiplayer-lobby-view')).toBeVisible({ timeout: 15000 });
  269 |     await expect(page2.locator('.multiplayer-lobby-view')).toBeVisible({ timeout: 15000 });
  270 | 
  271 |     const qmMatchedPath = path.join(screenshotDir, `${projectName}-8-quick-match-paired-lobby.png`);
  272 |     await page1.screenshot({ path: qmMatchedPath });
  273 |     console.log(`Saved screenshot: ${qmMatchedPath}`);
  274 | 
  275 |     await context1.close();
  276 |     await context2.close();
  277 |   });
  278 | });
  279 | 
```