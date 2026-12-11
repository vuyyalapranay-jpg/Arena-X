# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: phase6-online-multiplayer.spec.ts >> ARENA X — Phase 6 Online Multiplayer & Netplay >> Private Room Creation, Code Joining & Privacy Protection
- Location: tests\phase6-online-multiplayer.spec.ts:172:3

# Error details

```
Test timeout of 60000ms exceeded.
```

# Page snapshot

```yaml
- generic [ref=e4]:
  - banner [ref=e5]:
    - generic [ref=e6]:
      - button "BACK" [ref=e7] [cursor=pointer]
      - generic [ref=e11]: NETPLAY 2.5D
    - generic [ref=e19]:
      - generic [ref=e20]:
        - generic [ref=e21]: "FIGHTER TAG:"
        - textbox "Your Tag" [ref=e22]: Fighter_981
      - generic [ref=e23]: DISCONNECTED
  - generic [ref=e29]:
    - generic [ref=e32]: Network connection error
    - button "×" [ref=e33] [cursor=pointer]
  - generic [ref=e35]:
    - heading "HOST PRIVATE DUEL" [level=2] [ref=e36]
    - generic [ref=e38]:
      - generic [ref=e39]: ROOM NAME
      - textbox "e.g. Neo-Tokyo Dojo" [ref=e40]: CYBER ARENA
    - generic [ref=e41]:
      - generic [ref=e42]: LOBBY VISIBILITY
      - generic [ref=e43]:
        - button "PUBLIC" [ref=e44] [cursor=pointer]
        - button "PRIVATE" [ref=e49] [cursor=pointer]
      - generic [ref=e54]: Private rooms are hidden from the browser and require an invitation code or link.
    - generic [ref=e55]:
      - generic [ref=e56]: OPTIONAL PASSWORD
      - textbox "Leave blank for open access" [ref=e57]
    - generic [ref=e58]:
      - button "CANCEL" [ref=e59] [cursor=pointer]
      - button "CREATE & ENTER LOBBY" [active] [ref=e60] [cursor=pointer]
```