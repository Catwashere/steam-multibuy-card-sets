Buy Steam trading card sets from the Community Market in one order. The script checks which cards you already own, works out how many you still need, and fills Steam's multibuy page for you.

![Buying the cards missing for one set](https://raw.githubusercontent.com/Catwashere/steam-multibuy-card-sets/master/docs/images/finish-one-set.png)

## How to use it

1. Open one of your badge pages and press the button to buy its cards on the Market, next to the one to sell them. The script adds it there, even when the badge is complete.
2. Press **Buy card sets**, under the page title.
3. Choose what to buy, and review the quantities, prices and warnings.
4. Tick the Steam Subscriber Agreement at the bottom of Steam's page. You can do this before opening the dialog.
5. Press **Place order**.

## What you can buy

| Option                       | What it buys                                                                                                        |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| **One set**                  | One of each card, ignoring the ones you own                                                                         |
| **Finish one set** (default) | Only the cards you are missing for one full set                                                                     |
| **Finish max sets**          | As many full sets as copies you have of your most repeated card, up to the max badge level, minus the cards you own |
| **Max sets**                 | Every set you need to reach the max badge level, minus the cards you own                                            |

The max level is 5 for normal badges and 1 for foil badges. Seasonal sale badges have no limit, so both max options use the copies of your most repeated card. If the script gets the badge type wrong, change it with the checkbox in the max options.

![Finish max sets option](https://raw.githubusercontent.com/Catwashere/steam-multibuy-card-sets/master/docs/images/finish-max-sets.png)

_Screenshots use demo data: the game, cards and prices are made up._

## Before you order

- **Place order spends real money from your Steam wallet.** Check the maximum total first.
- **Pay up to** is the most you will pay for each card. It starts at 10% above the listed price, and you can change it for all the cards or one by one.
- These are buy orders: Steam's page tries to cancel whatever is not bought within a few seconds. Keep the page open until it finishes, and check the Market for any order left open.
- If Steam's total doesn't match the one in the dialog, nothing is ordered.
- Only the cards listed on the multibuy page can be bought. The script warns you if a card you need is not there.
- You must be signed in to Steam, with enough wallet balance for the maximum total.

## Privacy

The script only talks to Steam, and its settings are saved in your browser. It asks for no special permissions (`@grant none`).

## Links

- [Source code](https://github.com/Catwashere/steam-multibuy-card-sets)
- [Report a problem](https://github.com/Catwashere/steam-multibuy-card-sets/issues)
- Donate: [PayPal](https://paypal.me/darkswatcat) or [Steam](https://steamcommunity.com/tradeoffer/new/?partner=125728165&token=eo7gEMnx)
