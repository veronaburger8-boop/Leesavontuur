# Klankavontuur – handover for Claude Code

Klankavontuur is a game-based phonics programme for young children, in **Afrikaans and English**. It is the companion to **Leesavontuur** (already live): children learn their sounds here, then move on to reading in Leesavontuur. Build it as part of the Leesavontuur platform, reusing its accounts, child profiles, Paystack billing and look and feel.

Everything in this folder comes from a working prototype that the owner (Verona, a teacher) has tested and approved. The prototype is the reference for how every game looks and behaves:

- `prototype/klankavontuur-prototype.html` – open in a browser. One self-contained file: all games, both levels, both languages, sessions and the parent report. Recordings and pictures are embedded in it; the same files are provided separately in `audio/` and `images/`.
- `data/` – all game content as JSON.
- `audio/af`, `audio/en` – 604 recordings in Verona's own voice (mp3).
- `images/` – 234 pictures in one consistent "warm storybook" style (webp, 320–360 px).

Please read the prototype source alongside this document. Where they differ, ask Verona.

---

## 1. Product and integration

- **Separate product, same platform as Leesavontuur.** Same login, same parent account, same child profiles, same visual style. A parent with both products sees both from one place.
- **Installable web app (PWA)** first: home-screen icon, full-screen, touch-first, works on phones and tablets. App-store versions may come later.
- **Offline-friendly:** sounds and pictures should be cached so play is not blocked by a weak connection (many users are on mobile data). Load assets per game, never the whole library at once.
- **Child data:** comply with POPIA. Store only what reports need; no ads; no third-party tracking in the child area.

## 2. Pricing (Paystack, same setup as Leesavontuur)

| Plan | Price | Notes |
| --- | --- | --- |
| Free trial | R0 | **One full session** (warm-up, three games, finish, parent report) in the chosen level and language. Then prompt the parent to subscribe. |
| Klankavontuur | **R99 / month** | Up to **two children** per family, as Leesavontuur. |
| Bundle: Klankavontuur + Leesavontuur | **R169 / month** | Up to two children. Existing Leesavontuur subscribers should be able to upgrade to the bundle. |

Use the same Paystack account and bank account as Leesavontuur.

## 3. Parent controls

- Choose **language** (Afrikaans / English) and **level** (1 / 2) per child. A child can be on different levels in each language. The parent can change the level at any time.
- **Level-up suggestion:** after three sessions in a row at ≥90% "right first time", suggest moving up. **Ask the parent first**; never move a child automatically.

## 4. Levels

- **Level 1:** single letter sounds, **CVC words only** (one short vowel between two single consonants), Level 1 sight words, short sentences made only of CVC + sight words.
- **Level 2:** sound combinations (Afrikaans *aa ee oo uu oe ou ie ui*; English *sh ch th ck ng ee oo ai oa ar or*), consonant clusters (*bl kr st…*, *fr cr fl…*), and words combining both (*slaap, skaap, woord*). Words are handled as **chunks**: `sk-aa-p`, `sh-ee-p`. A chunk is always one tile / one carriage / one sound.
- A Level 3 (longer sentences, harder clusters) may be added later. Design levels as data, not code.

Word lists: `data/level1_words.json`, `data/level2_words.json` (word, chunks, image). Sight words: `data/level1_sight_words.json`, `data/level2_sight_words.json`. Sounds per level: `data/level1_sounds.json`, `data/level2_sounds.json`.

## 5. A session

Every session is five games, about 10–15 minutes:

1. **Warm-up:** always *Slaan die mol* (Whack-a-Mole).
2. **Three main games**, chosen from `session_main_pool` in `data/games.json`, rotating so the next session avoids the previous session's games.
3. **Fun finish:** one of *Volg die by*, *Geheue-kaarte*, *Woordsoeker* not already used that session.
4. **Report.**

Between games, show stars and a "next game" card. Children can also play any single game from the menu outside a session.

## 6. Feedback rules (important to Verona)

- **Correct answer:** a big green **tick** pops up briefly. **No spoken praise** during play.
- **Spoken praise** (*Mooi so! / Uitstekend! / Well done!* …) only **at the end of a game**, and *Welgedaan! / Well done!* between games and on the report.
- Wrong answer: gentle shake + "Probeer weer / Try again" text; counts against "right first time".
- Your voice still says the **word or sound** after a correct answer where that is part of learning (e.g. the word in Klank-treintjie).
- **Drag and drop** is preferred over tap-to-select for children. Where tapping is also offered, it is a fallback.
- **Sight words are shown in purple** wherever a child reads them, with a short legend.

## 7. The report

- **Child:** stars (1–3) per game.
- **Parent:** per game: right first time (x / y and %), time taken; a list of **sounds and words to practise** (missed items; feed these back into future sessions more often); comparison with the previous session; level-up suggestion (section 3). Store history per child, per language, per level, on the server.

## 8. The 19 games

IDs as in `data/games.json`. All 19 exist at both levels unless noted. Rounds are generated at random from the level's word pool unless the data gives fixed rounds.

| ID | Afrikaans / English | What the child does |
| --- | --- | --- |
| train | Klank-treintjie / Sound Train | Taps carriages left to right to hear each sound (chunk at L2), **chooses the matching picture out of three** (distractors share sounds), then says where a given sound is (tap its carriage). |
| pot | Towerpot / Magic Pot | Taps Listen; sounds drop into the pot one by one; picks the matching picture out of three. |
| det | Woordspeurder / Word Detective | L1: find a letter, a letter that appears twice, the odd word out, a sight word among look-alikes. L2: find a **chunk** in a word (tapping one letter highlights the whole chunk), odd word out (*boot/boom*), L2 sight word. |
| puz | Legkaart-woorde / Puzzle Words | Builds the word for a picture by dragging letter/chunk tiles into slots; later rounds add a distractor tile. |
| mon | Klankmonster / Sound Monster | Drags pictures to a monster: by first sound, last sound, rhyme, sound swap. L1 rounds in `level1_fixed_rounds.json`, L2 in `level2_sound_monster.json`. |
| rd | Doen wat jy lees / Read and Do | L1: drag cat/goat/ball onto bed/mat/bag following a written instruction (CVC + sight words only). **L2: five kinds of instruction in random order** – choose the picture, colour parts of a house drawing, move an object, tap in order, yes/no (`level2_read_and_do.json`). The child is meant to **read** the instruction; audio only via the speaker button. |
| sb | Sinbouer / Sentence Builder | Drags word cards into order to match a picture; last round has a distractor card. Then the sentence is read aloud. |
| bee | Volg die by / Follow the Bee | 1) keep finger on a bee tracing reading lines (L2: 4 lines, faster); 2) remember the order the bee visits tiles (L2: 4 tiles, chunks); 3) bee spells a word, child taps tiles in order. |
| clock | Woordbouer teen die klok / Beat the Clock | Build as many words as possible from a tile set before the timer ends (60/90/120 s or no timer). Real words not on the list are **saved for Verona to review**, not marked wrong. Personal best per child. L2 sets in `level2_beat_the_clock.json` include one combination tile. |
| mol | Slaan die mol / Whack-a-Mole | Hears a sound, whacks only moles showing that letter/chunk. Session warm-up. |
| ws | Woordsoeker / Word Search | Finds picture words in a grid by tapping first and last letter. L1: 5×5, left-to-right only. L2: 7×7, across and down. New grid every time. |
| mem | Geheue-kaarte / Memory Match | Turns cards to match each picture with its written word. |
| spy | Ek sien… / I Spy | "Ek sien met my kleine ogie iets wat begin met…" + a sound; taps every matching picture in a busy scene. **Sound clues only** (no whole-word clues at L1/L2). |
| gap | Vul die gaping / Missing Word | Chooses between two look-alike words to complete a sentence (`missing_word_templates.json`). After the right choice the whole sentence is read aloud with a **yellow dot jumping word to word**. |
| sight | Sigwoord-vanger / Sight Word Catcher | Hears a sight word, pops the matching balloon among look-alikes. |
| bingo | Klankbingo / Sound Bingo | 3×3 card; marks the called sound until a row, column or diagonal is complete. |
| rhyme | Rympaartjies / Rhyme Pairs | Taps two rhyming pictures; a line joins them. Rhyme = everything after the **first chunk** (so *skaap/slaap* rhyme). In Afrikaans a final *d* counts as *t* (*goud/hout*, *bed/net*). |
| jumble | Deurmekaar woorde / Jumbled Words | **Drags** letters/chunks onto each other to swap them until the word is right. |
| story | Storie-orde / Story Order | Drags pictures of a little story into numbered boxes. L1: 3-picture stories; L2: 4-picture stories (`level1_stories.json`, `level2_stories.json`). |

## 9. Audio

- File names are clip IDs: `{lang}-{type}-{slug}.mp3`, where type is `snd` (letter/chunk sound), `wrd` (word), `sig` (sight word) or `phr` (instruction, sentence or praise). The slug is the text lower-cased, accents removed, non-alphanumerics replaced by `_` (see `slug()` and `clipId()` in the prototype).
- Instructions that end in "…" (e.g. *Soek die letter…*, *Ek sien met my kleine ogie iets wat begin met…*) are followed by the sound or word clip.
- Sentences without a whole-sentence recording are read word by word from the word/sight-word clips.
- The English *ll* in *shell* uses the *l* sound.
- **No computer voice anywhere.** If a clip is missing, stay silent rather than use text-to-speech.
- Intentionally silent: the bee's score message and small helper lines for parents.

Verona records new clips on her iPhone in Voice Memos, one recording per section, which a recording page splits into clips. The real app should include a simple **admin recording/upload page** with the same idea, so she can add words without a developer.

## 10. Pictures

- One style throughout: *warm cosy storybook illustration, soft coloured-pencil and crayon texture, warm earthy colours, rounded gentle shapes, single centred subject on a plain cream background, no text*. Generated with Higgsfield (model `gpt_image_2_5`); higher-resolution originals are in Verona's Higgsfield library.
- Body parts and parts of things have a red arrow showing what is meant (*oor, poot, duim, chin, wing…*).
- Content files refer to pictures as `[name.webp]`. Several words share a picture (e.g. *boom/tree*, *skip/ship*, *vis/fish*).
- New pictures will be added over time: picture references should be data-driven, with an admin upload.

## 11. Language rules Verona has corrected – keep them

- *Welgedaan* (not *Weldoen*); plural of *wa* is *waens*.
- Afrikaans uses *rot*, not *rat*; *at* is not an Afrikaans word; *staart* is not Afrikaans (it is *stert*) – removed.
- *mus* is a beanie (not a cap; a cap is *pet*); beetroot is *beet* (not *biet*).
- *Mamma en Pappa sit* – both capitalised as names. SA English uses **mom**, not *mum*.
- *meer* was removed (its picture looked like a dam).
- Doen wat jy lees at Level 1 must use only CVC + sight words. *put* is a Level 1 English sight word.

Any new word, sentence or instruction must be checked by Verona before children see it.

## 12. Known follow-ups

- Verona wants to review how some single sounds come across (e.g. English *i* in *lid*).
- Whole-sentence recordings would make the read-along smoother (optional).
- Level 3, if needed later.
- Possible later idea: a simple "flash the sound" activity with speech recognition (not part of launch).

## 13. Suggested build order

1. Data model: levels, words (with chunks), sentences, games, clips, pictures – all as content, loaded from the server.
2. Child area: game menu per level/language, then port the 19 games from the prototype one by one (shared drag-and-drop, tick feedback, audio player with offline caching).
3. Sessions and the parent report, stored per child.
4. Billing: free first session, R99, R169 bundle, two children, via the existing Paystack integration.
5. Admin: upload recordings and pictures, edit word lists, review the "unknown words" saved by Woordbouer.
6. PWA install and offline caching; test on low-end Android phones and on a weak connection.
