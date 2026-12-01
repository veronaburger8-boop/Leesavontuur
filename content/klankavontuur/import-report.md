# Klankavontuur import report

Written automatically by `npm run klank:import` from the files in `content/klankavontuur/data`. Nothing was rewritten.
Items under **Please check** were imported as **In review** (6 in all), so children won't see them until you approve them. Everything else was imported as **Published**.

## Summary

| | Afrikaans L1 | Afrikaans L2 | English L1 | English L2 |
| --- | --- | --- | --- | --- |
| Sounds | 21 | 17 | 24 | 18 |
| Words | 57 | 75 | 53 | 63 |
| Sight words | 37 | 12 | 38 | 9 |

Games: 19. Rounds and other game content: 127 (train 8, pot 8, det 10, puz 8, mon 16, rd 33, sb 16, bee 4, clock 8, story 8, gap 8).
Recordings: 604 (301 Afrikaans, 303 English). Pictures: 234. Screen texts: 200.

## Please check

| Where | What to check |
| --- | --- |
| English Level 1 rd round #1 (level1_fixed_rounds.json en.rd[0]) | Level 1 sentences may only use CVC words and Level 1 sight words: “on” is neither. |
| English Level 1 rd round #2 (level1_fixed_rounds.json en.rd[1]) | Level 1 sentences may only use CVC words and Level 1 sight words: “on” is neither. |
| English Level 1 rd round #3 (level1_fixed_rounds.json en.rd[2]) | Level 1 sentences may only use CVC words and Level 1 sight words: “in” is neither. |
| English Level 1 rd round #4 (level1_fixed_rounds.json en.rd[3]) | Level 1 sentences may only use CVC words and Level 1 sight words: “in”, “on” are neither. |
| English Level 1 sb round #3 (level1_fixed_rounds.json en.sb[2]) | Level 1 sentences may only use CVC words and Level 1 sight words: “on” is neither. |
| English Level 1 sb round #4 (level1_fixed_rounds.json en.sb[3]) | Level 1 sentences may only use CVC words and Level 1 sight words: “in” is neither. |

## Good to know (not blocking)

These don't stop anything from being published. As agreed, the games stay silent where there is no recording (no computer voice).

| Where | Note |
| --- | --- |
| Afrikaans Level 1 det round #5 (level1_fixed_rounds.json af.det[4]) | No recording of “dis”: it will be silent. |
| Afrikaans Level 1 clock set #1 (level1_fixed_rounds.json af.clock[0]) | No recording of “as”: it will be silent. |
| English Level 1 det round #5 (level1_fixed_rounds.json en.det[4]) | No recording of “then”: it will be silent. |

- Afrikaans screen texts without a recording of their own (shown as text only): `tag`, `hello`, `hellosub`, `note`, `back`, `hear`, `playagain`, `next`, `done`, `listen`, `listenAgain`, `detChunk`, `levelPick`, `level`, `l2note`, `hearAgain`, `spyWord`, `spyWordSay`, `nu`, `session`, `sessSub`, `sessPlan`, `sessGo`, `sessNext`, `sessStep`, `repTitle`, `repParents`, `repGame`, `repFirst`, `repTime`, `repPractise`, `repNone`, `repPrev`, `repFirstSess`, `repLevel`, `repAgain`, `flashI`, `flashHear`, `flashYes`, `flashNo`, `flashParent`, `flashLater`, `memMoves`, `puzzle`, `mHint`, `rdHelp`, `rdColour`, `swLegend`, `beeStart`, `beeScore`, `watch`, `time`, `noTime`, `start`, `check`, `clear`, `built`, `best`, `missed`, `unkList`, `newBest`, `sec`.
- English screen texts without a recording of their own (shown as text only): `tag`, `hello`, `hellosub`, `note`, `back`, `hear`, `playagain`, `next`, `done`, `listen`, `listenAgain`, `detChunk`, `levelPick`, `level`, `l2note`, `hearAgain`, `spyWord`, `spyWordSay`, `nu`, `session`, `sessSub`, `sessPlan`, `sessGo`, `sessNext`, `sessStep`, `repTitle`, `repParents`, `repGame`, `repFirst`, `repTime`, `repPractise`, `repNone`, `repPrev`, `repFirstSess`, `repLevel`, `repAgain`, `flashI`, `flashHear`, `flashYes`, `flashNo`, `flashParent`, `flashLater`, `memMoves`, `puzzle`, `mHint`, `rdHelp`, `rdColour`, `swLegend`, `beeStart`, `beeScore`, `watch`, `time`, `noTime`, `start`, `check`, `clear`, `built`, `best`, `missed`, `unkList`, `newBest`, `sec`.
- Pictures not used by any word or round yet: none, every picture is used.
- Recordings not linked to a word, sound or sentence in the data files (5): af-sig-vier, af-wrd-nat, af-wrd-woord, en-sig-dad, en-snd-qu. They are kept; games may still use them.
- In Word Detective, the look-alike words beside the right one (such as *dis* or *then*) are only read, never heard, so a missing recording there doesn't matter.
