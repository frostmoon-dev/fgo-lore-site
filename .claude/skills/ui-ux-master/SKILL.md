---
name: ui-ux-master
description: Design and build apps, tools, websites, phone and foldable interfaces, social posts, posters and information graphics that look made for their subject and are easy to use. Use for new designs, redesigns, art direction, design systems, animation, critique and pixel-precise checks. For copy-only tasks, use the requested writing workflow.
---

# UI/UX Master

One draft that gets polished stays the first idea. This skill makes you look at three, choose with your eyes, and let someone who has never seen the page use it. Each step leaves a file. Do them in order and don't skip one because the page already looks good.

Paths start at this folder. `look.py`, `audit.py` and `fold.py` need Python with Playwright, Chromium and Pillow. Small fix requested? Do steps 1, 5 and 7 for the part that changes.

## 1. Write the answer first

Write `answer.md`, fourteen lines at most:

- Who opens this, where, holding what, and what do they want to know or do in the first five seconds?
- What does the request need that it doesn't say? Someone who seats guests at a wedding also needs to know who can't sit together.
- What does it open on? Something about things people already have opens on a marked sample of them. Something that starts with a decision or a plan opens on that decision, with a sensible default filled in and what follows from it in view.
- The answer itself, in the words and numbers they would see. Everything that is running, late or due now belongs to it, each with its action.
- The hard case: the longest name, the empty day, the thing that went wrong, the moment after the deadline.
- What does this subject look like, sound like or work like that no other business shares? List five real objects, marks, tools or habits.

Then write the sample data as real content, hard case included. All drafts use the same data. Invent people and places, and never take them from the user's files, accounts or location.

Read the one guide that fits: [tool](references/tool.md) for screens people work with, [page](references/page.md) for things people buy, visit or read, [phone](references/phone.md) for apps, [graphic](references/graphic.md) for posts, posters and charts. If the request names a folding phone, read [fold](references/fold.md) as well, before the first draft. Existing product? Its components, tokens and language come first.

## 2. Build three first screens

Build `a.html`, `b.html` and `c.html`: only the first screen, at 390 and 1280 px, with real data, real type and the real picture. Rough code is fine, a rough look is not. Each starts from a different thing on your list and answers in a different form. Examples of form: a list, a timeline, a map, one object, a sentence, a wall board, a drawing you can operate. Same layout in other colors counts as one draft. Give each draft its own typeface and its own ground color as well, both taken from the subject. The voices are in [craft](references/craft.md).

If you can start helpers, give each draft to its own helper with `answer.md`, the data, one starting object, and the guide. Don't tell a helper about the other drafts. Otherwise build them one after another and close each before you start the next.

## 3. Choose from the picture

```sh
python3 scripts/look.py compare drafts.png a.html b.html c.html
```

Open `drafts.png`. Better, give a fresh helper only that picture, the client's own sentence and the first brief in [judge](references/judge.md). Drop every draft a stranger can't read without a legend or an explanation. Of the others take the one that answers fastest and could belong to nobody else. If two are close, take the bolder one. Then list what the losers did better and carry over at most two of those things. If none is strong, name what all three share, drop it and build three more.

## 4. Build the whole thing

Keep the chosen first screen and make everything after it as good. Write one line per section that says what it shows that nothing above it did. Cut the section if you can't. Every control works, every action can be undone or says what it costs, and every list has its empty, long and failed state.

The client must be able to use it tomorrow. A beautiful sample day that forgets everything on reload loses to a plainer page that takes real entries. For tools and apps that means: add, change and remove one's own things, one clear way to clear the samples, saved on the device, the real clock. For a shop it means an order that runs to its confirmation, with the parts you can't provide named plainly.

Set the scales before the second component: at most six text sizes, one row of spacing steps, one accent with one meaning. [Craft](references/craft.md) has the numbers and the traps. For a drawn, photographed or lit subject read [picture](references/picture.md) first. It comes with a studio that renders real product pictures.

## 5. Use it

```sh
python3 scripts/look.py use states page.html
python3 scripts/look.py play day page.html
python3 scripts/audit.py page.html --out checks/1 --widths 320,390,768,1280 --states
```

The first command presses every control on a fresh page and puts every state on one sheet per width. Read each tile. Did the thing you pressed answer where you were looking? Did anything else jump, change size or vanish? The second goes on for forty presses without a reset, as a whole day would. It fills in every field, corrects what the page refuses, orders, changes, removes and finally reloads. Read its tiles in order, the last ones most closely: the finished item that still holds the best place, the header that no longer fits its new words, the message from the last order above the new one, the empty end. If it never reached the confirmation, find out why. Then finish the job by hand once, with your own entry, fast, pressing each new button the moment it appears, and reload. The third lists overflow, contrast, small targets, spacing and type that changes with a choice. Fix the causes and run all three again.

For a folding phone also run `python3 scripts/fold.py fold.png page.html`. Read the [folding guide](references/fold.md) for what to check while typing, opening and closing. Repeat this check after the last edit.

## 6. Let someone else judge, twice

Give a fresh helper the page, the client's sentence and the second brief in [judge](references/judge.md). They get no word about your idea, your steps or this skill. They return the three reasons a client would pick a competitor's page. Fix the first reason completely, even if it means rebuilding the first screen, then the other two. Go back to step 5. Then do it once more with a new helper.

The second round only repairs. Add nothing new, because nobody will look at it again. After the very last edit run all three commands of step 5 once more and look at every sheet.

Without helpers, look at `states` again after a break in the work, starting with the smallest tile, and answer the brief in writing before you touch the code.

## 7. Compare with your first draft

```sh
python3 scripts/look.py compare final.png a.html page.html
```

Use the draft you chose. If the final page lost something the draft had, such as air, speed or nerve, put it back. Ship when you would choose the final page without knowing which one is newer.

Hand over the page, what you checked and what is unfinished. Say what is live, what is a prototype and what is sample data.
