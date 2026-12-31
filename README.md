# Steam Multibuy Card Sets

A userscript that buys Steam trading card sets from the Community Market. It checks which cards you already own, works out how many you still need, and fills Steam's multibuy page for you.

![Buying the cards missing for one set](docs/images/finish-one-set.png)

## Installation

1. Install a userscript manager, such as [Tampermonkey](https://www.tampermonkey.net/) or [Violentmonkey](https://violentmonkey.github.io/).
2. [Install **Steam Multibuy Card Sets**](https://openuserjs.org/install/catwashere/Steam_Multibuy_Card_Sets.user.js) and confirm in your userscript manager. You can also find it on [OpenUserJS](https://openuserjs.org/users/catwashere).

## Features

- **Only what you need**: the cards you own are read from your badge page and subtracted from the order.
- **One set or many**: complete a single set, or buy enough for the max badge level.
- **Foil badges**: foil cards are checked against your foil badge.
- **Event badges**: seasonal sale badges have no level limit, and the script takes that into account.
- **Always at hand**: the button to buy the cards is at the top of your badge page, even when you already have the full set.
- **Your price**: choose how much above the listed price you are willing to pay, for all the cards or one by one.
- **Checked before ordering**: if Steam's total doesn't match the one you saw, nothing is ordered.

## How to use it

1. Open one of your badge pages and press the button to buy its cards on the Market, above the cards. The script adds it there, even when the badge is complete.
2. Press **Buy card sets**, under the page title.
3. Choose what to buy, and review the quantities, prices and warnings.
4. Tick the Steam Subscriber Agreement at the bottom of Steam's page. You can do this before opening the dialog.
5. Press **Place order**.

### What to buy

| Option              | What it buys                                                                                                        |
| ------------------- | ------------------------------------------------------------------------------------------------------------------- |
| **One set**         | One of each card, ignoring the ones you own                                                                         |
| **Finish one set**  | Only the cards you are missing for one full set. This is the default                                                |
| **Finish max sets** | As many full sets as copies you have of your most repeated card, up to the max badge level, minus the cards you own |
| **Max sets**        | Every set you need to reach the max badge level, minus the cards you own                                            |

![Finish max sets option](docs/images/finish-max-sets.png)

The max level is 5 for normal badges and 1 for foil badges. Event badges have no limit, so both max options use the copies of your most repeated card. If an event badge is not detected, or a normal one is detected by mistake, change it with the checkbox shown in the max options.

### Prices

**Pay up to** is the most you will pay for each card. By default it is 10% above the listed price; change the percentage for all the cards, or edit the price of a single one.

_Screenshots use demo data: the game, cards and prices are made up._

### Options

- **Retries** and **Wait before a retry**: what to do when Steam limits requests (429) or fails while loading your badge. By default, 3 retries, 10 seconds apart.
- **Debug**: writes details to the browser console.

## Good to know

- **Place order** spends real money from your Steam wallet. Check the maximum total first.
- These are buy orders: Steam's page tries to cancel whatever is not bought within a few seconds. Keep the page open until it finishes, and check the Market for any order left open.
- Only the cards listed on the multibuy page can be bought. The script warns you if a card you need is not there.
- You must be signed in to Steam, with a wallet that has enough balance for the maximum total.
- Your data stays in your browser: the script only talks to Steam.

[Pull requests](https://github.com/Catwashere/steam-multibuy-card-sets/pulls) are welcome!

## Changelog

v1.1.1 - The button to buy the cards also works when you don't own any of them

v1.1.0 - Button to buy the cards at the top of your badge pages

v1.0.0 - First release

## License

[Apache-2.0](LICENSE)

## Support this project

This script is free and open source. If you want to support its development, you can donate:

[![PayPal donate](<https://img.shields.io/badge/PayPal-donate-00457c.svg?logo=paypal&logoColor=rgb(1,63,113)>)](https://paypal.me/darkswatcat)
[![Steam donate](https://img.shields.io/badge/Steam-donate-000000.svg?logo=steam)](https://steamcommunity.com/tradeoffer/new/?partner=125728165&token=eo7gEMnx)
