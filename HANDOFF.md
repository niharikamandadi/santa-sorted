# Santa Sorted: handoff

Last updated Saturday 19 December 2026, about 10:40 PM IST, with the Santa chat release. It covers where the project stands, why it is built this way, and how to carry on safely.

**This repo is public, so this file is too.** It contains no passwords, keys, AWS account ID or email addresses. Keep it that way.

## 1. Where things stand

| | |
|---|---|
| Live site | https://santa-sorted.amplify.app |
| Live version | `main`, which includes every feature below, up to the anonymous Santa chat |
| Waiting to be released | Nothing |
| **Feature freeze** | **On since this release. Bug fixes only** |
| Tests | 48 passing |
| AWS region | Mumbai (`ap-south-1`) |
| AWS plan | Free plan |
| Deadline | Form closes at midnight IST at the end of Sunday 20 December. **Aim to submit by 9 PM.** |

**Still to do**

1. Try the chat on the live site with a test group that has already been drawn.
2. Get 5 people into the demo group, and don't draw names in it before recording.
3. Record the video (target 4 PM Sunday; the script runs to about 2:45), fill in the form (7 PM), submit (9 PM).
4. Check the hackathon rules on disclosing AI coding tools. Claude Code was used to build this.

**Sunday plan**

| By | What |
|---|---|
| 1 PM | Chat checked, demo group ready, one practice run done |
| 4 PM | Video recorded |
| 7 PM | Form filled in, links checked in a private window |
| 9 PM | Submitted |

## 2. Rules

- **Never run `npx ampx sandbox delete`.** The "sandbox" is the live backend. Deleting it destroys every account, group and draw.
- **Feature freeze: bug fixes only.** It was planned for 1 PM Sunday and started early, on Saturday night after the chat release. The video must match the live app.
- **Work on `dev`.** A push to `main` publishes the site automatically, so merge only with Niharika's approval.
- **Don't create or deploy AWS resources without asking first.**
- **Don't upgrade the AWS plan, create an AWS Organization, or enable IAM Identity Center with one.** Creating an Organization moves a Free plan account to a paid plan and ends its credits.
- **Never create root access keys.**
- **Commit after each working step, with clear messages and no `Co-Authored-By: Claude` line.** `.claude/settings.json` turns it off. Don't rewrite pushed commits.
- **Practise on a test group.** Neither a draw nor a removal can be undone in the app.

## 3. What was built, phase by phase

| Phase | What it added | Main commits |
|---|---|---|
| 0. AWS account | MFA, a $5 budget alert, an everyday IAM user, `aws login`, one-time CDK setup (`CDKToolkit`) | none |
| 1. Draw logic | Fair draw, dropout repair, tests against brute force | `96df8c1`, `363062e` |
| 2. Login and backend | Cognito login, AppSync API, one Lambda, one DynamoDB table, create and list groups | `0b0f8b1`, `a718b8f` |
| 3. Joining | Invite links, wishlists, off-limits lists | `4c9adee`, `b08f5ae`, `c82bfed` |
| 4. Draw and reveal | Organiser draws, each person sees only their own match | `fe98110`, `82c1df0` |
| 5. Public site | Amplify Hosting connected to `main` | `434b830`, `169b7b6` |
| 6. Dropouts | Organiser removes someone, the app re-matches as few people as possible | `f07ca81`, `e160010` |
| Design pass | Winter look, gift box reveal, group progress | `8aea6c6`, `20153b0` |
| Submission drafts | Tagline, README, video script | `402c63f`, `ae328d6`, `c5a2dcd` |
| Date and gifts ready | Exchange date with countdown, "gift bought", organiser's total | `5513ffe`, `4837847` |
| Santa chat | Anonymous messages between a Santa and their giftee | `55e4248`, `2f3bca3`, `815a773` |
| AI gift helper | Not built. Bedrock access was blocked, and the feature freeze now rules it out for this submission | none |

## 4. How it works

```
React app (Amplify Hosting)
   |  signs in with Cognito and gets a token
   v
AppSync (checks the token)
   v
One Lambda (all permission checks and logic)
   v
One DynamoDB table
```

### Where the code is

| Path | What it does |
|---|---|
| `lib/draw/draw.ts` | The draw and the dropout repair. No AWS code |
| `lib/dates.ts` | Calendar date maths for the countdown |
| `amplify/backend.ts` | Defines the table and gives only the Lambda access to it |
| `amplify/data/resource.ts` | The API: every operation and its fields |
| `amplify/functions/api/handler.ts` | Entry point. Reads the user from the token and hides internal errors |
| `amplify/functions/api/common.ts` | Table keys, loading a group, transactions with retries |
| `amplify/functions/api/groups.ts` | Create, list, join, group details, exchange date |
| `amplify/functions/api/preferences.ts` | Wishlists and off-limits |
| `amplify/functions/api/draw.ts` | Run the draw, remove a member, gifts bought |
| `amplify/functions/api/chat.ts` | Anonymous chat |
| `src/api.ts` | The website's calls to the backend |
| `src/GroupPage.tsx`, `src/Reveal.tsx`, `src/Chat.tsx` | The main screens |

### What is in the table

| Partition key | Sort key | Contents |
|---|---|---|
| `GROUP#<id>` | `META` | Name, budget, organiser, invite code, status, `version`, expected size, exchange date |
| `GROUP#<id>` | `MEMBER#<userId>` | Display name, wishlist, off-limits list, `boughtFor` |
| `GROUP#<id>` | `DRAW` | The whole giver-to-receiver map, and who was re-matched |
| `CHAT#<id>` | `<santa>#<giftee>` | Random chat ID and the messages |

Two indexes: `byUser` (my groups) and `byInvite` (find a group from its invite code).

### Limits

4 to 200 people, at least 3 left after a dropout, 50 groups per user, budget up to 100,000, 20 wishes of 200 characters, 100 messages of 300 characters per chat.

## 5. Decisions, and what we rejected

### Data and privacy

**All data goes through one Lambda.**
- *Why:* every privacy rule lives in one place, and the browser has no route to the database.
- *Rejected:* Amplify models, the usual tutorial approach, where the browser reads tables under per-model access rules. One wrong rule could expose every assignment.

**The whole draw is one database item.**
- *Why:* it saves completely or not at all. A half-saved draw can't exist.
- *Rejected:* one item per person, which needs a large transaction and makes the one-to-one rule harder to protect.

**A `version` number on each group.**
- *Why:* joins, off-limits changes, draws and removals all raise it, and a draw saves only if it hasn't changed. Someone joining mid-draw can't be left out.
- *Rejected:* locking the group during a draw. A crash could leave it locked.

**`boughtFor` stores who the gift is for, not a yes/no `bought` flag.**
- *Why:* after a dropout, a "yes" would carry over to someone you haven't bought for. Storing the person means the mark stops counting by itself when the match changes.

**The chat has no timestamps, shown or stored.**
- *Why:* "sent at 11:42 PM" could help someone guess who their Santa is. Message order is enough.

**Chat replies use a random chat ID.**
- *Why:* the giftee can reply without the server ever telling them who the Santa is. It also stops a page left open from before a re-match from messaging the new person.
- *Rejected:* sending any form of the Santa's ID, even scrambled.

**Old chats are deleted in the same transaction as the re-match.**
- *Why:* hiding them would let an old conversation reappear if the same pair were matched again later.

**Off-limits works both ways, and failed draws are explained vaguely.**
- *Why:* naming the pairs that block a draw would reveal private lists.
- *Rejected:* a limit on off-limits per person. A limit of `floor(n/2) - 1` guarantees a draw, but is 0 while a group has only 2 or 3 people, so it would block everyone early on. Checking at draw time is simpler.

### Algorithms

**The draw uses rejection sampling: shuffle, and start again on any conflict.**
- *Why:* every valid draw is equally likely.
- *Rejected:* using the result of Kuhn's matching algorithm directly. It is valid but not fair. In 18,000 runs with 4 people, each of the 9 possible draws should appear about 2,000 times; they ranged from 1,615 to 2,265. Its chi-square score was 290 against a limit of 24.
- *Rejected:* shuffling and then patching conflicts, which is also biased.
- *Kuhn is still used* to check first that a draw is possible, and as a fallback after 10,000 failed shuffles.

**Mutual pairs (A has B, and B has A) are allowed.**
- *Why:* banning them would tell you your giftee isn't your Santa.
- *Rejected:* forcing one big circle, which is the Hamiltonian cycle problem and hard in general.

**Dropouts use BFS to find the smallest repair.**
- *Why:* the fewest people get a new match, and gifts already bought mostly stay useful.
- *Rejected:* a full redraw. It hides slightly more (see section 7) but wastes everyone's shopping.
- *Why not DFS:* it finds a chain of swaps, but not the shortest.

**At least 4 people for a draw.**
- *Why:* with 3 there are only two possible draws, so seeing your own match reveals everyone's.

### AWS

**Mumbai region.**
- *Why:* closest to the users.

**`aws login` with an IAM user, MFA on.**
- *Why:* the laptop gets temporary credentials, so there is no permanent key to leak.
- *Rejected:* access keys, which last until someone deletes them.
- *Rejected:* IAM Identity Center, which Amplify's guide uses. Its normal setup creates an AWS Organization, which ends the Free plan.
- *Trade-off:* the user has `AdministratorAccess`. Fine for a solo weekend; a team would narrow it.

**The sandbox is the live backend.**
- *Why:* it was already deployed and tested, and one backend meant fewer moving parts with little time left.
- *Rejected:* a separate live backend. It is the right choice for a real product, and the first thing to change after the hackathon.
- *Trade-off:* backend updates reach real users immediately, and `sandbox delete` would be a disaster.

**Amplify Gen 3 hosting for the website only.**
- *Why:* the console now creates Gen 3 apps. AWS's docs say these build the website but don't deploy a Gen 2 backend.
- *Rejected:* deploying the backend from `amplify.yml`. We wrote one, then removed it, because it relies on variables that the docs say Gen 3 doesn't set.
- *Rejected:* Gen 3's "Add a database and authentication" option. It creates a separate Postgres database and login system.
- *Settings:* branch `main`, Vite, `npm ci`, `npm run build`, output `dist`, database option off.

**`amplify_outputs.json` is committed.**
- *Why:* the website's build needs the backend's addresses. It holds no secrets, and every visitor's browser receives the same values.

### Website

**Page addresses come after a `#`, such as `/#/join/<code>`.**
- *Why:* it works on any static host without extra rules, and browsers don't send that part to the server, so invite codes stay out of its logs.
- *Rejected:* a routing library, for only three pages.

**Refresh instead of live updates.** Simpler, and enough for this app.

**Frontend types come from the backend code.** Amplify's generated types came out too loose, so `src/api.ts` states the types itself.

## 6. How to release

Do this only with Niharika's approval. Start on `dev` with nothing uncommitted.

1. **Check the code.**
   ```
   npm run build
   npm test
   npm ci --dry-run --ignore-scripts
   ```
   The last command must not print `npm error`. If it does, see section 9.
2. **Check the AWS login.** Run `aws sts get-caller-identity`. It should show `santa-dev`. If not, run `aws login`; a session lasts up to 12 hours.
3. **Update the backend** (about 2 minutes). Skip this if nothing in `amplify/` or `lib/` changed.
   ```
   npx ampx sandbox --once
   ```
   Keep `--once`. Without it, every later code save deploys too.
4. **Commit `amplify_outputs.json`** on `dev` and push.
5. **Check it** with `npm run dev`, which uses the live backend.
6. **Publish the website.** Amplify builds it automatically, usually in about a minute.
   ```
   git push origin dev:main
   ```
7. **Check the live site** on a phone using mobile data.

**The backend always goes first.** The new website may ask for fields the old backend doesn't have. This order is safe only while backend changes add things. If a change renames or removes something, the current site will break until the new one is published.

**To undo a website release:** `git revert` the commits on `dev`, then push to `main`. We haven't needed this, so it is untested. Saved data is not affected.

## 7. Privacy

### What the app guarantees

- You see only your own wishlist, off-limits list, match and match's wishlist.
- The organiser can't see anyone else's match, off-limits list or chat.
- The organiser sees how many gifts are ready, with no names. Other members don't see the number.
- Everyone sees how many wishlists have been added, but not whose.
- A giftee's chat never contains their Santa's name or ID.
- After a dropout, only the people whose match changed are told.
- People outside a group get the same "Group not found" answer whether or not it exists.

Tests cover the main guarantees. For the chat, five protections were broken on purpose to check that the tests notice. One was missed at first, so a test was added, and all five are now caught.

### What it can't guarantee

- **Whoever runs the AWS account can open the database** and read everything, including draws and chats.
- **Very small groups leak by logic.** With 3 people left, everyone can work out all the matches. The app warns the organiser.
- **Dropouts reveal a little.** Someone who knows the algorithm may work out who the person who left *used to* have. No current match is revealed by this.
- **A chat that disappears is a clue.** If yours vanishes just after someone leaves, they may have been your Santa.
- **Timing is a clue.** If "gifts ready" goes up just after Asha says she went shopping, the organiser can guess.
- **People can give themselves away** by signing a message or through their writing style.

### Other known limits

- The organiser can't leave or hand over the group, and members can't remove themselves.
- Sometimes no re-match is possible, mostly in small groups with many off-limits. The draw then stays as it was.
- A draw can't be undone or repeated.
- No notifications. People have to open the app.
- Cognito's built-in email sender allows about 50 emails a day, which limits sign-ups.
- One backend for both testing and real use.

## 8. Bedrock and the AI helper

**Not part of this submission**, because of the feature freeze. These notes are for later.

Checked on Saturday evening with read-only commands:

- Models are offered in Mumbai, but all 12 we checked there said `NOT_AUTHORIZED`, and every quota we checked was 0.
- It isn't an IAM problem, since the user is an administrator. Other users report the same on new and Free plan accounts. We found no official page confirming the cause.
- The fix is a support case (Account and billing) asking AWS to enable Amazon Nova Lite. Don't upgrade the plan for this, because it may not help.
- Cost isn't the obstacle: roughly $0.31 for 1,000 suggestions with Nova Lite, assuming 2,000 tokens in and 600 out for each.

To check again:
```
aws bedrock get-foundation-model-availability --region ap-south-1 --model-id amazon.nova-lite-v1:0
```
Look for `"authorizationStatus": "AUTHORIZED"`.

If it is ever built: Strands Agents has a TypeScript version that would fit the existing Lambda. The helper should see only the giftee's wishlist and the budget, never names or IDs.

## 9. Problems we hit

- **The site doesn't load on the home network.** On Saturday night, IPv6 on this network was failing for other sites too, including aws.amazon.com. Over IPv4 the site answered 12 out of 12 times, and it loaded fine on mobile data. If it happens again, use a phone hotspot, and check this before recording the video.
- **`npm install` can break the lock file.** It happened twice, and would make the live build fail. After adding a package, run `npm ci --dry-run --ignore-scripts`. If it prints `npm error`, copy `package.json` and `package-lock.json` to an empty folder, run `npm install --package-lock-only --ignore-scripts` there, and copy the lock file back.
- **Backend tests need Java.** The first run downloads DynamoDB Local, so it is slower. They use ports 8123 and 8124.
- **Docker got stuck** on this laptop and isn't needed. Quit it to free memory.
- **`aws` not found in a terminal:** restart VS Code so it picks up the new PATH.

## 10. Interview questions

**What happens when you click Draw names?**
The Lambda checks you are the organiser and loads the group. Kuhn's algorithm confirms a draw is possible. Then it shuffles until no rule is broken, and saves the result only if the group hasn't changed.

**Why not just use Kuhn's result?**
It is valid but not fair: some draws come up more often than others. We measured it.

**Why is reshuffling fair?**
Every ordering is equally likely, and throwing out the invalid ones doesn't favour any of the valid ones.

**How slow can reshuffling get?**
With about `d` off-limits per person, roughly one shuffle in `e^(d+1)` works. For `d = 3` that is about 55 tries. After 10,000 it falls back to Kuhn's result.

**What happens when someone drops out?**
Their Santa has nobody to give to, and their giftee has no Santa. BFS finds the shortest chain of swaps (an augmenting path) that joins the two, which changes the fewest people.

**Why BFS and not DFS?**
BFS finds a shortest path, and the path's length is the number of people whose match changes.

**What if there is no path?**
By Berge's theorem, no valid draw exists with the current off-limits. The app says so and changes nothing.

**What if something fails halfway through a removal?**
Removing the person, saving the new matches and deleting old chats are one transaction. All of it happens or none of it does.

**What if someone joins during the draw?**
Joining raises the group's `version`. The draw saves only if the version is the one it read, so it is refused and the organiser draws again.

**What if 20 people join at once?**
They all update the same group record, so DynamoDB may reject some. The code retries those after a short random wait. A test has 20 people join at once, and all 20 get in.

**What if the organiser double-clicks Draw?**
The version check lets only one draw save.

**Why can't someone pretend to be another user?**
Cognito signs a token at login and AWS verifies it. The Lambda takes the user ID only from that token, never from the request.

**How are wishlists kept private?**
The server never sends them to the wrong person, so there is nothing hidden in the page to find.

**Can the organiser cheat?**
Not through the app: they receive only their own match. Whoever runs the AWS account could open the database, and we say so.

**Why use a transaction to create a group?**
The group and its organiser are saved together, so a group can't exist without an organiser.

**Why not save "bought = yes"?**
After a dropout it would carry over to a person you haven't bought for. Saving who it was for fixes that.

**How can a giftee reply without knowing their Santa?**
The reply carries only a random chat ID. The server finds the Santa, checks the ID, and never sends the name back.

**How do you know the tests work?**
Small groups are compared with brute force, a chi-square test checks fairness, and for the chat we broke the rules on purpose to see the tests fail.

**What does Amplify do with the backend code?**
It uses AWS CDK to turn the TypeScript into a CloudFormation template, and CloudFormation creates the resources.

**What is continuous deployment here?**
Every push to `main` builds and publishes the website. Work happens on `dev`, so merging is the release. The backend is updated by hand, first.

**What would you change for a real product?**
Separate test and live backends, narrower AWS permissions, email notifications, and letting organisers hand over a group.
