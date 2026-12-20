# Santa Sorted: design notes

How Santa Sorted works, why it is built this way, and what it can't promise. For what the app does and how to run it, see the [README](../README.md).

## Architecture

```
React app (Amplify Hosting)
   |  signs in with Amazon Cognito and gets a token
   v
AWS AppSync (checks the token)
   v
One AWS Lambda (all permission checks and logic)
   v
One Amazon DynamoDB table
```

Everything runs in the Mumbai region (`ap-south-1`), the closest to our users. The backend is defined in TypeScript with Amplify Gen 2.

### Where the code is

| Path | What it does |
|---|---|
| `lib/draw/draw.ts` | The draw and the dropout repair. No AWS code |
| `amplify/backend.ts` | Defines the table and gives only the Lambda access to it |
| `amplify/data/resource.ts` | The API: every operation and its fields |
| `amplify/functions/api/handler.ts` | Entry point. Reads the user from the token and hides internal errors |
| `amplify/functions/api/common.ts` | Table keys, loading a group, transactions with retries |
| `amplify/functions/api/groups.ts` | Create, list, join, group details, exchange date |
| `amplify/functions/api/preferences.ts` | Wishlists and off-limits |
| `amplify/functions/api/draw.ts` | Run the draw, remove a member, gifts bought |
| `amplify/functions/api/chat.ts` | Anonymous chat |
| `src/` | The React app |

### What is in the table

| Partition key | Sort key | Contents |
|---|---|---|
| `GROUP#<id>` | `META` | Name, budget, organiser, invite code, status, `version`, expected size, exchange date |
| `GROUP#<id>` | `MEMBER#<userId>` | Display name, wishlist, off-limits list, `boughtFor` |
| `GROUP#<id>` | `DRAW` | The whole giver-to-receiver map, and who was re-matched |
| `CHAT#<id>` | `<santa>#<giftee>` | Random chat ID and the messages |

Two indexes: `byUser` (my groups) and `byInvite` (find a group from its invite code).

## Key decisions

### Data and privacy

**All data goes through one Lambda.**
- *Why:* every privacy rule lives in one place, and the browser has no route to the database.
- *Rejected:* Amplify models, where the browser reads tables under per-model access rules. One wrong rule could expose every assignment.

**The whole draw is one database item.**
- *Why:* it saves completely or not at all. A half-saved draw can't exist.
- *Rejected:* one item per person, which needs a large transaction and makes the one-to-one rule harder to protect.

**A `version` number on each group.**
- *Why:* joins, off-limits changes, draws and removals all raise it, and a draw saves only if it hasn't changed. Someone joining mid-draw can't be left out, and a double-click can't draw twice.
- *Rejected:* locking the group during a draw. A crash could leave it locked.

**A removal is one transaction.**
- *Why:* removing the person, saving the new matches and deleting old chats all happen together, or not at all.

**`boughtFor` stores who the gift is for, not a yes/no `bought` flag.**
- *Why:* after a dropout, a "yes" would carry over to someone you haven't bought for. Storing the person means the mark stops counting by itself when the match changes.

**Chat replies use a random chat ID.**
- *Why:* the giftee can reply without the server ever telling them who the Santa is. It also stops a page left open from before a re-match from messaging the new person.
- *Rejected:* sending any form of the Santa's ID, even scrambled.

**The chat has no timestamps, shown or stored.**
- *Why:* "sent at 11:42 PM" could help someone guess who their Santa is. Message order is enough.

**Old chats are deleted when a match changes.**
- *Why:* hiding them would let an old conversation reappear if the same pair were matched again later.

**Off-limits works both ways, and failed draws are explained vaguely.**
- *Why:* naming the pairs that block a draw would reveal private lists.
- *Rejected:* capping how many people each member can mark. A cap low enough to guarantee a draw would be 0 while a group has only 2 or 3 people, so nobody could set theirs early on.

### Algorithms

**The draw uses rejection sampling: shuffle, and start again on any conflict.**
- *Why:* every valid draw is equally likely. Every ordering is equally likely to begin with, and throwing out the invalid ones doesn't favour any of the valid ones.
- *Rejected:* using the result of Kuhn's matching algorithm directly. It is valid but not fair. In 18,000 runs with 4 people, each of the 9 possible draws should appear about 2,000 times; they ranged from 1,615 to 2,265. Its chi-square score was 290 against a limit of 24.
- *Rejected:* shuffling and then patching conflicts, which is also biased.
- *Cost:* with about `d` off-limits per person, roughly one shuffle in `e^(d+1)` works. For `d = 3` that is about 55 tries.
- *Kuhn is still used* to check first that a draw is possible, and as a fallback after 10,000 failed shuffles.

**Mutual pairs (A has B, and B has A) are allowed.**
- *Why:* banning them would tell you your giftee isn't your Santa.
- *Rejected:* forcing one big circle, which is the Hamiltonian cycle problem and hard in general.

**Dropouts use breadth-first search to find the smallest repair.**
- *Why:* when someone leaves, their Santa has nobody to give to and their giftee has no Santa. The shortest chain of swaps (an augmenting path) that joins the two changes the fewest people, so gifts already bought mostly stay useful.
- *Rejected:* a full redraw. It reveals slightly less (see the limits below) but wastes everyone's shopping.
- *Rejected:* depth-first search, which finds a chain of swaps but not the shortest.
- *If there is no such chain,* Berge's theorem says no valid draw exists with the current off-limits, so the app says so and changes nothing.

**At least 4 people for a draw.**
- *Why:* with 3 there are only two possible draws, so seeing your own match reveals everyone's.

### Hosting and website

**One backend for now.** The live site uses the backend we developed against.
- *Why:* it was already deployed and tested, and it meant fewer moving parts in a hackathon weekend.
- *Rejected, for now:* separate test and live backends. That is the first thing we would change for a real product.

**Amplify Hosting builds only the website.** A push to `main` publishes it. Backend changes are deployed first, by hand.
- *Why:* the new Gen 3 hosting builds the site but doesn't deploy a Gen 2 backend.
- *Rejected:* deploying the backend from an `amplify.yml` build file, which relies on settings that Gen 3 hosting doesn't provide.

**`amplify_outputs.json` is committed.**
- *Why:* the website's build needs the backend's addresses. It holds no secrets, and every visitor's browser receives the same values.

**Page addresses come after a `#`, such as `/#/join/<code>`.**
- *Why:* it works on any static host, and browsers don't send that part to the server, so invite codes stay out of its logs.

**Refresh instead of live updates.** Simpler, and enough for this app.

## Privacy

### What the app guarantees

- You see only your own wishlist, off-limits list, match and match's wishlist.
- Your identity comes from the verified sign-in token, never from the request.
- The organiser can't see anyone else's match, off-limits list or chat.
- The organiser sees how many gifts are ready, with no names. Other members don't see the number.
- Everyone sees how many wishlists have been added, but not whose.
- The server never adds a Santa's name or ID to what their giftee receives.
- After a dropout, only the people whose match changed are told.
- People outside a group get the same "Group not found" answer whether or not it exists.

### What it can't guarantee

- **Whoever runs the AWS account can open the database** and read everything, including draws and chats.
- **Very small groups leak by logic.** With 3 people left, everyone can work out all the matches. The app warns the organiser.
- **Dropouts reveal a little.** Someone who knows the algorithm may work out who the person who left *used to* have. No current match is revealed by this.
- **A chat that disappears is a clue.** If yours vanishes just after someone leaves, they may have been your Santa.
- **Timing is a clue.** If "gifts ready" goes up just after Asha says she went shopping, the organiser can guess.
- **People can give themselves away** by signing a message or through their writing style.

## Other known limits

- The organiser can't leave or hand over the group, and members can't remove themselves.
- Sometimes no re-match is possible, mostly in small groups with many off-limits. The draw then stays as it was.
- A draw can't be undone or repeated.
- No notifications. People have to open the app.
- Cognito's built-in email sender allows about 50 emails a day, which limits sign-ups.
- Sizes: 4 to 200 people, at least 3 left after a dropout, 50 groups per user, 20 wishes of 200 characters, and 100 messages of 300 characters per chat.

## Testing

48 automated tests cover the algorithms and the backend.

- **Correct:** on small groups, the draw and the repair are compared with brute force.
- **Fair:** a chi-square test checks that every valid draw is equally likely.
- **Safe under load:** the backend runs against DynamoDB Local, including 20 people joining at once, and someone joining or leaving at the exact moment something else saves.
- **Private:** for every pair in a test group, the giftee's chat is checked for their Santa's name or ID, and for any unexpected field. Other tests check that marking a gift or chatting changes nothing in anyone else's data.
- **Testing the tests:** we broke five chat protections on purpose. The tests missed one, so we added a check for it, and now all five are caught.
