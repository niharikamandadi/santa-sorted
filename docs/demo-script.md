# Demo video script

Target: about 2 minutes 45 seconds. Record the phone-sized site, and speak at a normal pace.

## Before you record

1. Create a group called "Block B Girls Hostel" with a budget of 500 and 6 people expected. Use test accounts and first names only.
2. Get 5 people in, including you as organiser. Add wishlists for at least 4, and have one person mark another as off-limits. Don't draw names yet. Set the exchange date to 24 December, and have two members ready to mark their gifts as bought.
3. Use two browser windows: a normal one signed in as the organiser, and a private one signed in as a member.
4. In the browser's developer tools, switch both to a phone-sized view. Hide bookmarks and notifications.
5. Do one full practice run with a **different** group, because a draw can't be undone.
6. Keep email addresses, passwords and the AWS account ID off the screen.

## Script

| Time | On screen | Say |
|---|---|---|
| 0:00-0:17 | Login page | "Secret Santa usually starts with paper slips in a bowl. Then someone picks their own name, and someone drops out a week later. Fixing it means one person sees the whole list. Santa Sorted fixes that." |
| 0:17-0:42 | Organiser: open the group, point to the countdown and the lights, click Copy link | "I create a group, set a budget and share one link. The lights show who's still missing: five of six have joined, and four wishlists are in. I pick the exchange day, and everyone sees the countdown." |
| 0:42-0:58 | Member: show the wishlist, then off-limits | "Everyone adds a private wishlist, and can mark people they shouldn't be matched with, like a roommate. Nobody else can see that list, not even the organiser." |
| 0:58-1:12 | Organiser: click Draw names and confirm | "When we're ready, I draw names. Nobody gets themselves, off-limits pairs are respected, and every valid draw is equally likely." |
| 1:12-1:28 | Member: tap the gift box, pause on the card | "Each person gets a gift to open. Here's who I'm buying for, and their wishlist. I only ever get my own match. The server never sends me anyone else's." |
| 1:28-1:42 | Member: under Ask a question, send "What's your size?" | "I can ask them a question, and they can reply. To them, it's just from 'Your Secret Santa'. The server never tells them who I am." |
| 1:42-1:56 | Member: click I've bought the gift. Then refresh the organiser's page | "Once I've bought it, I mark it. The organiser sees how many gifts are ready, but never whose." |
| 1:56-2:16 | Organiser: remove a member. Then show the notice, if it's in one of your windows | "Now someone drops out. The app finds the shortest chain of swaps, so as few people as possible get a new match. Only they are told, and I don't see who." |
| 2:16-2:37 | README architecture diagram | "It runs on AWS: Amplify Hosting, Cognito for login, AppSync, one Lambda and DynamoDB. The draw is a graph matching problem, and tests compare it with brute force to check that it's valid and fair." |
| 2:37-2:45 | Reveal card, with the web address | "Fair draws. Private wishlists. Zero drama. That's Santa Sorted." |

## If something goes wrong

- **The re-match notice isn't in your two windows:** that's expected, since only one or two people change. Say the line over the organiser's page.
- **No draw is possible:** untick some off-limits and try again.
- **The gifts-ready number drops after you remove someone:** that's correct. A gift stops counting if its giver now has a different person, or if its giver left.
- **You want to show the giftee's side of the chat:** it only works if your two windows happen to be a Santa and their giftee. If not, show the Santa's side only.
- **You run over 2:50:** shorten the off-limits part first. Keep the draw, the reveal and the dropout.
