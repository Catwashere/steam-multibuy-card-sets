// ==UserScript==
// @name            Steam Multibuy Card Sets
// @namespace       https://openuserjs.org/users/catwashere/scripts
// @description     Buy one card set, or every set still missing for your badge, from the Steam Market multibuy page
// @copyright       2026, catwashere (https://openuserjs.org/users/catwashere)
// @license         Apache-2.0
// @author          Catwashere
// @version         1.1.1
// @match           *://steamcommunity.com/market/multibuy*
// @match           *://steamcommunity.com/id/*/gamecards/*
// @match           *://steamcommunity.com/profiles/*/gamecards/*
// @run-at          document-idle
// @noframes
// @grant           none
// @updateURL       https://openuserjs.org/meta/catwashere/Steam_Multibuy_Card_Sets.meta.js
// @downloadURL     https://openuserjs.org/install/catwashere/Steam_Multibuy_Card_Sets.user.js
// ==/UserScript==

(function () {
    "use strict";

    const SETTINGS_KEY = "MultibuySets.Settings";
    const NORMAL_MAX_LEVEL = 5;
    const FOIL_MAX_LEVEL = 1;
    // Only "one" ignores the cards already owned
    const MODES = {
        one: "One set",
        finish: "Finish one set",
        finishMax: "Finish max sets", // as many sets as copies of the most repeated card, within the level limit
        fullMax: "Max sets", // every set up to the max badge level
    };
    const defaultSettings = {
        percent: 10, // suggested price, percent above the listed one
        maxErrors: 3, // retries for the badge page
        errorLimiter: 10000, // ms to wait before a retry
        debug: false,
    };

    let settings = loadSettings();
    let mode = "finish"; // a key of MODES, not saved: every page starts with this one
    let rows = [];
    let groups = [];
    let dialog = null;
    let abort = null;

    ///// Settings and helpers /////

    function loadSettings() {
        let saved = null;
        try {
            saved = JSON.parse(localStorage.getItem(SETTINGS_KEY));
        } catch (e) {
            // broken settings: start again from the defaults
        }
        const result = Object.assign({}, defaultSettings);
        Object.keys(defaultSettings).forEach(function (key) {
            if (saved && typeof saved[key] === typeof defaultSettings[key]) {
                result[key] = saved[key];
            }
        });
        return result;
    }

    function saveSettings() {
        localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    }

    function debugPrint(...args) {
        if (settings.debug) {
            console.log("[Multibuy Sets]", ...args);
        }
    }

    function el(tag, props, ...children) {
        const node = document.createElement(tag);
        Object.assign(node, props || {});
        children.forEach((child) => node.append(child));
        return node;
    }

    function plural(n, word) {
        return n + " " + word + (n === 1 ? "" : "s");
    }

    ///// Prices: Steam's own functions, always in hundredths /////

    function currencyCode() {
        return window.GetCurrencyCode(window.g_rgWalletInfo.wallet_currency);
    }

    function formatPrice(amount) {
        return window.v_currencyformat(amount, currencyCode());
    }

    // 0 when the text is not a valid price
    function parsePrice(text) {
        const amount = window.GetPriceValueAsInt(String(text).trim());
        return Number.isFinite(amount) && amount > 0 ? amount : 0;
    }

    function priceStep() {
        return window.IsCurrencyWholeUnits(currencyCode()) ? 100 : 1;
    }

    function suggestedPrice(listed) {
        if (listed === 0) {
            return 0;
        }
        // rounded first, so that 100 * 1.1 is not 110.00000000000001
        const raised = Math.round(listed * (100 + settings.percent) * 100) / 10000;
        return Math.ceil(raised / priceStep()) * priceStep();
    }

    ///// Multibuy page /////

    // Returns what is missing in the page, or "" when the script can work
    function pageProblem() {
        const functions = ["GetPriceValueAsInt", "v_currencyformat", "GetCurrencyCode", "IsCurrencyWholeUnits", "UpdateOrderTotal"];
        const missing = functions.filter((name) => typeof window[name] !== "function");
        if (!Array.isArray(window.g_rgItemNameIds) || !Array.isArray(window.g_rgMarketHashNames)) {
            missing.push("item list");
        }
        if (!document.getElementById("market_multibuy_purchase")) {
            missing.push("Place Order button");
        }
        if (missing.length > 0) {
            return "Steam changed this page and the script can't use it safely (missing: " + missing.join(", ") + ").";
        }
        if (!window.g_rgWalletInfo || !window.g_rgWalletInfo.wallet_currency) {
            return "Your Steam wallet is not available on this page. Add funds to it first.";
        }
        return "";
    }

    function imageHash(img) {
        const match = img && /\/economy\/image\/([^/?]+)/.exec(img.getAttribute("src") || "");
        return match ? match[1] : "";
    }

    function normalizeName(name) {
        return name.replace(/\//g, "-").replace(/\s+/g, " ").trim().toLowerCase();
    }

    function readRows() {
        return window.g_rgItemNameIds.map(function (nameId, index) {
            const hashName = window.g_rgMarketHashNames[index];
            const qtyInput = document.getElementById("buy_" + nameId + "_qty");
            const priceInput = document.getElementById("buy_" + nameId + "_price");
            const parts = /^(\d+)-(.+)$/.exec(hashName || "");
            if (!parts || !qtyInput || !priceInput) {
                throw new Error("Can't read item " + (hashName || nameId) + " on this page.");
            }
            const suffix = / \((Foil|Foil Trading Card|Trading Card)\)$/.exec(parts[2]);
            const name = suffix ? parts[2].slice(0, suffix.index) : parts[2];
            // defaultValue is the price Steam wrote when the page was loaded
            const listed = parsePrice(priceInput.defaultValue);
            return {
                name: name,
                appId: parts[1],
                foil: Boolean(suffix && suffix[1].startsWith("Foil")),
                image: imageHash(document.getElementById("buy_" + nameId + "_image")),
                qtyInput: qtyInput,
                priceInput: priceInput,
                listed: listed,
                price: suggestedPrice(listed),
                card: null,
                qty: 0,
            };
        });
    }

    ///// Badge page /////

    // "Level 56, 5,600 XP" in any language: the level is the number whose hundredfold is also there
    function parseLevel(text) {
        const numbers = (text.match(/\d+(?:[.,'\u00a0\u202f ]\d{3})*(?!\d)/g) || []).map((n) => Number(n.replace(/\D/g, "")));
        const level = numbers.find((n) => n > 0 && numbers.includes(n * 100));
        if (level === undefined) {
            throw new Error("Can't read the badge level.");
        }
        return level;
    }

    function readCards(doc) {
        const cards = Array.from(doc.querySelectorAll(".badge_card_set_card")).map(function (node) {
            const titleNode = node.querySelector(".badge_card_set_title");
            const qtyNode = node.querySelector(".badge_card_set_text_qty");
            const name = titleNode
                ? Array.from(titleNode.childNodes)
                      .filter((child) => child.nodeType === Node.TEXT_NODE)
                      .map((child) => child.textContent)
                      .join("")
                      .replace(/\s+/g, " ")
                      .trim()
                : "";
            const owned = qtyNode ? parseInt(qtyNode.textContent.replace(/\D/g, ""), 10) : 0;
            if (name === "" || Number.isNaN(owned) || (!qtyNode && !node.classList.contains("unowned"))) {
                throw new Error("Can't read how many cards you own.");
            }
            return { name: name, owned: owned, image: imageHash(node.querySelector("img.gamecard")), row: null };
        });
        if (cards.length === 0) {
            throw new Error("Can't find the cards of this badge.");
        }
        return cards;
    }

    function parseBadge(doc) {
        if (!doc.querySelector(".badge_gamecard_page")) {
            throw new Error("Steam didn't show your badge page. Check that you are signed in.");
        }
        let level = 0;
        const info = doc.querySelector(".badge_current .badge_info_description");
        if (info) {
            const title = info.querySelector(".badge_info_title");
            const levelLine = title && title.nextElementSibling;
            level = parseLevel(levelLine ? levelLine.textContent : "");
        } else if (!doc.querySelector(".badge_empty_name, .badge_empty_circle")) {
            throw new Error("Can't read the badge level.");
        }

        const titleNode = doc.querySelector(".badge_title");
        return { title: titleNode ? titleNode.textContent.replace(/\s+/g, " ").trim() : "Badge", level: level, cards: readCards(doc) };
    }

    function sleep(ms, signal) {
        return new Promise(function (resolve, reject) {
            const timer = setTimeout(resolve, ms);
            signal.addEventListener("abort", function () {
                clearTimeout(timer);
                reject(new DOMException("Aborted", "AbortError"));
            });
        });
    }

    async function fetchBadge(group, signal, onRetry) {
        const url = "/my/gamecards/" + group.appId + "/" + (group.foil ? "?border=1" : "");
        for (let errors = 0; ;) {
            let problem;
            try {
                const response = await fetch(url, { signal: signal, credentials: "same-origin", cache: "no-store" });
                debugPrint(url, response.status);
                if (response.ok) {
                    const text = await response.text();
                    return parseBadge(new DOMParser().parseFromString(text, "text/html"));
                }
                problem = response.status === 429 ? "Steam is limiting requests (429)" : "Steam answered with error " + response.status;
                if (response.status !== 429 && response.status < 500) {
                    throw Object.assign(new Error(problem + "."), { final: true });
                }
            } catch (e) {
                // a network failure is a TypeError; anything else won't be fixed by a retry
                if (e.name !== "TypeError") {
                    throw e;
                }
                problem = "Can't connect to Steam";
            }
            errors++;
            if (errors > settings.maxErrors) {
                throw new Error(problem + ".");
            }
            debugPrint(problem, "retry", errors);
            onRetry(problem + ". Retry " + errors + " of " + settings.maxErrors + " in " + settings.errorLimiter / 1000 + " s...");
            await sleep(settings.errorLimiter, signal);
            onRetry("");
        }
    }

    function isEventBadge(badge) {
        return badge.level > NORMAL_MAX_LEVEL || /\b(Winter|Summer|Spring|Autumn|Holiday|Lunar(?: New Year)?) Sale\b|Steam Awards|Lunar New Year/i.test(badge.title);
    }

    function matchCards(group) {
        const free = new Set(group.badge.cards);
        const take = function (row, test) {
            const card = row.card ? null : Array.from(free).find(test);
            if (card) {
                row.card = card;
                card.row = row;
                free.delete(card);
            }
        };
        group.rows.forEach((row) => take(row, (card) => normalizeName(card.name) === normalizeName(row.name)));
        // names on the badge page can be translated, pictures are the same on both pages
        group.rows.forEach((row) => take(row, (card) => row.image !== "" && card.image === row.image));
    }

    ///// What to buy /////

    // How many full sets the chosen option aims for, with the reason in words
    function setsGoal(group, mode) {
        const badge = group.badge;
        const copies = Math.max(...badge.cards.map((card) => card.owned));
        const most = "Your most repeated card has " + copies + (copies === 1 ? " copy" : " copies");
        if (group.event) {
            // no level limit, so the copies are the only possible goal for both max options
            return { sets: copies, left: Infinity, text: "level " + badge.level + ", event badge without a level limit. " + most + ", so the goal is " + plural(copies, "full set") };
        }
        const maxLevel = group.foil ? FOIL_MAX_LEVEL : NORMAL_MAX_LEVEL;
        const left = Math.max(0, maxLevel - badge.level);
        const text = "level " + badge.level + " of " + maxLevel + (group.foil ? " (foil)" : "") + ", " + plural(left, "set") + " to go";
        if (mode === "finishMax" && left > 0) {
            const sets = Math.min(left, copies);
            return { sets: sets, left: left, text: text + ". " + most + ", so the goal is " + plural(sets, "full set") };
        }
        return { sets: left, left: left, text: text };
    }

    // Sets row.qty and returns { total, count, blockers, warnings, info }
    function makePlan() {
        const plan = { total: 0, count: 0, blockers: [], warnings: [], info: [] };
        const max = mode === "finishMax" || mode === "fullMax";
        groups.forEach(function (group) {
            const label = group.badge ? group.badge.title : "App " + group.appId + (group.foil ? " (foil)" : "");
            if (!group.badge) {
                const text = label + ": " + (group.error || "loading your badge...");
                group.rows.forEach((row) => (row.qty = mode === "one" ? 1 : 0));
                if (mode !== "one") {
                    plan.blockers.push(text);
                } else if (group.error) {
                    plan.warnings.push(text + " Your badge was not checked.");
                }
                return;
            }
            const goal = setsGoal(group, mode);
            const needed = (card) => Math.max(0, (max ? goal.sets : 1) - (mode === "one" ? 0 : card.owned));
            if (mode === "finish") {
                const have = group.badge.cards.filter((card) => card.owned > 0).length;
                const all = group.badge.cards.length;
                plan.info.push(label + ": level " + group.badge.level + ". You own " + have + " of the " + all + " cards" + (have === all ? ", so you already have a full set." : "."));
            } else {
                plan.info.push(label + ": " + goal.text + ".");
            }
            group.rows.forEach((row) => (row.qty = row.card ? needed(row.card) : 0));

            const strangers = group.rows.filter((row) => !row.card).map((row) => row.name);
            if (strangers.length > 0) {
                plan.warnings.push("Not a card of this badge, won't be bought: " + strangers.join(", ") + ".");
            }
            const absent = group.badge.cards.filter((card) => !card.row && needed(card) > 0);
            if (absent.length > 0) {
                plan.warnings.push("Missing from this page, so the set stays incomplete: " + absent.map((card) => card.name + " x" + needed(card)).join(", ") + ".");
            }
            if (!max && goal.left === 0) {
                plan.warnings.push("This badge is already at its max level, another set can't be used for it.");
            }
        });

        rows.forEach(function (row) {
            if (row.qty === 0) {
                return;
            }
            if (row.price === 0) {
                plan.blockers.push(row.name + (row.listed === 0 ? " has no price on the market right now. Enter what you want to pay." : ": enter a valid price."));
                return;
            }
            if (row.listed > 0 && row.price > row.listed * 2) {
                plan.warnings.push(row.name + ": your price is more than double the listed one.");
            }
            plan.count += row.qty;
            plan.total += row.qty * row.price;
        });

        if (plan.blockers.length === 0) {
            if (plan.count === 0) {
                plan.blockers.push("Nothing to buy.");
            } else if (plan.total > Number(window.g_rgWalletInfo.wallet_balance)) {
                plan.blockers.push("The maximum total is more than your wallet balance.");
            }
        }
        return plan;
    }

    ///// Order /////

    // Fills Steam's own form and presses its button. Returns the reason when nothing was ordered.
    function placeOrder(plan) {
        const agreement = document.getElementById("market_multi_accept_ssa");
        const button = document.getElementById("market_multibuy_purchase");
        if (!agreement || !agreement.checked) {
            return "Read and tick the Steam Subscriber Agreement at the bottom of the page first, then try again.";
        }
        if (window.g_bPurchaseInProgress !== false) {
            return "Steam is still working on another order.";
        }
        const before = rows.map((row) => [row.qtyInput.value, row.priceInput.value]);
        rows.forEach(function (row) {
            row.qtyInput.value = String(row.qty);
            // Steam rejects the whole order if any price is empty, even with quantity 0
            row.priceInput.value = formatPrice(row.price || row.listed || priceStep());
        });
        const valid = window.UpdateOrderTotal();
        const same = rows.every((row) => Number(row.qtyInput.value) === row.qty && (row.qty === 0 || parsePrice(row.priceInput.value) === row.price));
        if (!valid || !same || window.g_nOrderTotal !== plan.total || button.style.display === "none") {
            debugPrint("order check failed", valid, same, window.g_nOrderTotal, plan.total);
            rows.forEach(function (row, i) {
                row.qtyInput.value = before[i][0];
                row.priceInput.value = before[i][1];
            });
            window.UpdateOrderTotal();
            return "Steam's total doesn't match this one, so nothing was ordered.";
        }
        debugPrint("placing order", plan.total);
        button.click();
        return "";
    }

    ///// Dialog /////

    function numberOption(label, value, min, max, onChange) {
        const input = el("input", { type: "number", min: min, max: max, value: value, className: "mbs_input mbs_small" });
        input.addEventListener("change", function () {
            const number = input.value === "" ? NaN : Number(input.value);
            input.value = Number.isFinite(number) ? Math.min(max, Math.max(min, number)) : value;
            onChange(Number(input.value));
            saveSettings();
        });
        return el("label", {}, label + " ", input);
    }

    function closeDialog() {
        if (dialog) {
            if (abort) {
                abort.abort();
            }
            dialog.remove();
            dialog = null;
        }
    }

    function openDialog() {
        if (dialog) {
            return;
        }
        const problem = pageProblem();
        dialog = el("dialog", { id: "mbs_dialog" });
        document.body.append(dialog);
        dialog.addEventListener("close", closeDialog);
        const close = el("button", { type: "button", className: "mbs_button mbs_grey", textContent: "Cancel" });
        close.addEventListener("click", closeDialog);
        const heading = el("h3", { textContent: "Buy card sets" });

        let failure = problem;
        if (!failure) {
            try {
                rows = readRows();
                if (rows.length === 0) {
                    failure = "There are no items on this page.";
                }
            } catch (e) {
                failure = e.message;
            }
        }
        if (failure) {
            dialog.append(heading, el("p", { className: "mbs_error", textContent: failure }), el("div", { className: "mbs_buttons" }, close));
            dialog.showModal();
            return;
        }

        groups = [];
        rows.forEach(function (row) {
            let group = groups.find((g) => g.appId === row.appId && g.foil === row.foil);
            if (!group) {
                group = { appId: row.appId, foil: row.foil, rows: [], badge: null, error: "", event: false };
                groups.push(group);
            }
            group.rows.push(row);
        });

        const modes = el("div", { className: "mbs_line" });
        Object.keys(MODES).forEach(function (key) {
            const radio = el("input", { type: "radio", name: "mbs_mode", value: key, checked: mode === key });
            radio.addEventListener("change", function () {
                mode = key;
                update();
            });
            modes.append(el("label", {}, radio, " " + MODES[key]));
        });
        modes.append(
            numberOption("Pay up to this % above the listed price:", settings.percent, 0, 1000, function (value) {
                settings.percent = value;
                rows.forEach(function (row) {
                    row.price = suggestedPrice(row.listed);
                    row.ui.price.value = row.price ? formatPrice(row.price) : "";
                });
                update();
            }),
        );

        const events = el("div", { className: "mbs_line" });
        const table = el("table");
        table.append(el("thead", {}, el("tr", {}, ...["Card", "Owned", "Buy", "Listed", "Pay up to", "Total"].map((text) => el("th", { textContent: text })))));
        const body = el("tbody");
        table.append(body);
        rows.forEach(function (row) {
            const price = el("input", { type: "text", className: "mbs_input", value: row.price ? formatPrice(row.price) : "" });
            price.setAttribute("aria-label", "Price for " + row.name);
            price.addEventListener("input", function () {
                row.price = parsePrice(price.value);
                row.price = Math.round(row.price / priceStep()) * priceStep();
                update();
            });
            price.addEventListener("blur", function () {
                if (row.price) {
                    price.value = formatPrice(row.price);
                }
            });
            row.ui = { price: price, owned: el("td"), qty: el("td"), total: el("td"), tr: el("tr") };
            row.ui.tr.append(el("td", { textContent: row.name + (row.foil ? " (Foil)" : "") }), row.ui.owned, row.ui.qty, el("td", { textContent: row.listed ? formatPrice(row.listed) : "No price" }), el("td", {}, price), row.ui.total);
            body.append(row.ui.tr);
        });

        const status = el("p", { className: "mbs_status" });
        const messages = el("div", { id: "mbs_messages" });
        const total = el("div", { id: "mbs_total" });
        const order = el("button", { type: "button", id: "mbs_order", className: "mbs_button" });
        const orderError = el("p", { className: "mbs_error" });
        const debug = el("input", { type: "checkbox", checked: settings.debug });
        debug.addEventListener("change", function () {
            settings.debug = debug.checked;
            saveSettings();
        });
        const options = el(
            "details",
            {},
            el("summary", { textContent: "Options" }),
            el(
                "div",
                { className: "mbs_line" },
                numberOption("Retries:", settings.maxErrors, 0, 20, (value) => (settings.maxErrors = value)),
                numberOption("Wait before a retry (s):", settings.errorLimiter / 1000, 1, 600, (value) => (settings.errorLimiter = value * 1000)),
                el("label", {}, debug, " Debug"),
            ),
        );

        let plan = null;
        function update() {
            plan = makePlan();
            rows.forEach(function (row) {
                row.ui.owned.textContent = row.card ? row.card.owned : "-";
                row.ui.qty.textContent = row.qty;
                row.ui.total.textContent = row.qty && row.price ? formatPrice(row.qty * row.price) : "-";
                row.ui.tr.classList.toggle("mbs_off", row.qty === 0);
            });
            messages.replaceChildren(
                ...plan.info.map((text) => el("p", { textContent: text })),
                ...plan.warnings.map((text) => el("p", { className: "mbs_warning", textContent: text })),
                ...plan.blockers.map((text) => el("p", { className: "mbs_error", textContent: text })),
            );
            total.textContent = plural(plan.count, "card") + ". Maximum total: " + formatPrice(plan.total) + ". Wallet: " + formatPrice(Number(window.g_rgWalletInfo.wallet_balance));
            order.disabled = plan.blockers.length > 0;
            order.textContent = order.disabled ? "Place order" : "Place order (" + formatPrice(plan.total) + ")";
            orderError.textContent = "";
            events.hidden = !mode.toLowerCase().endsWith("max") || events.childElementCount === 0;
        }

        order.addEventListener("click", function () {
            const reason = placeOrder(plan);
            if (reason) {
                orderError.textContent = reason;
            } else {
                closeDialog();
            }
        });

        dialog.append(heading, modes, events, status, messages, el("div", { className: "mbs_scroll" }, table), total, orderError, options, el("div", { className: "mbs_buttons" }, close, order));
        update();
        dialog.showModal();

        abort = new AbortController();
        loadBadges(abort.signal, status, events, update);
    }

    async function loadBadges(signal, status, events, update) {
        for (const group of groups) {
            status.textContent = "Checking your badge...";
            try {
                const badge = await fetchBadge(group, signal, (text) => (status.textContent = text || "Checking your badge..."));
                if (signal.aborted) {
                    return;
                }
                group.badge = badge;
                group.event = !group.foil && isEventBadge(badge);
                matchCards(group);
                debugPrint(
                    badge.title,
                    "level",
                    badge.level,
                    badge.cards.map((card) => card.name + "=" + card.owned + (card.row ? "" : " (not on page)")),
                );
                if (!group.foil) {
                    const box = el("input", { type: "checkbox", checked: group.event });
                    box.addEventListener("change", function () {
                        group.event = box.checked;
                        update();
                    });
                    events.append(el("label", {}, box, " " + badge.title + " is an event badge without a level limit (seasonal sales)"));
                }
            } catch (e) {
                if (signal.aborted) {
                    return;
                }
                debugPrint(e);
                group.error = e.message;
            }
            update();
        }
        status.textContent = "";
    }

    ///// Button on the badge page /////

    // Finds the link of one of Steam's own buttons, which only exist on your own badges
    function findMarketLink(root, page) {
        return Array.from(root.querySelectorAll(".gamecards_inventorylink a")).find((link) => new URL(link.href).pathname === "/market/" + page);
    }

    function multibuyUrl(items) {
        return location.origin + "/market/multibuy?appid=753" + items.map((item) => "&items[]=" + encodeURIComponent(item) + "&qty[]=1").join("");
    }

    async function fetchOk(url) {
        const response = await fetch(url, { credentials: "same-origin" });
        debugPrint(url, response.status);
        if (!response.ok) {
            throw new Error("Steam answered with error " + response.status);
        }
        return response;
    }

    async function isOnMarket(hashName) {
        const response = await fetchOk("/market/orderbook?q=Load&qp=" + encodeURIComponent(JSON.stringify([753, hashName])));
        const answer = await response.json();
        if (!answer.data || typeof answer.data.success !== "boolean") {
            throw new Error("Can't read the market's answer");
        }
        return answer.data.success;
    }

    // The badge page only has the names of the cards. The market adds a suffix to some of them, so each one is checked there.
    async function findMarketNames() {
        const appId = /\/gamecards\/(\d+)/.exec(location.pathname)[1];
        const foil = new URLSearchParams(location.search).get("border") === "1";
        let doc = document;
        if (document.documentElement.lang !== "en") {
            // the market only knows the English names
            const response = await fetchOk(location.pathname + "?l=english" + (foil ? "&border=1" : ""));
            doc = new DOMParser().parseFromString(await response.text(), "text/html");
        }
        const suffixes = foil ? [" (Foil)", " (Foil Trading Card)"] : ["", " (Trading Card)"];
        const names = await Promise.all(
            readCards(doc).map(async function (card) {
                for (const suffix of suffixes) {
                    const hashName = appId + "-" + card.name.replace(/\//g, "-") + suffix;
                    if (await isOnMarket(hashName)) {
                        return hashName;
                    }
                }
                debugPrint("not on the market:", card.name);
                return "";
            }),
        );
        // the dialog warns about the cards left out here
        return names.filter((name) => name !== "");
    }

    // Steam puts its button to buy at the bottom, and only when there are cards left to collect
    function addBuyButton() {
        const top = document.querySelector(".badge_detail_tasks .gamecards_inventorylink");
        if (!top || document.getElementById("mbs_buy") || findMarketLink(top, "multibuy")) {
            return;
        }
        const label = el("span", { textContent: "Buy these cards on the Market" });
        const button = el("a", { id: "mbs_buy", className: "btn_grey_grey btn_medium", href: "#" }, label);
        const buy = findMarketLink(document, "multibuy");
        const sell = findMarketLink(top, "multisell");
        if (buy) {
            // Steam sometimes writes this link with the host of its images
            const url = new URL(buy.href);
            button.href = location.origin + url.pathname + url.search;
            label.textContent = buy.textContent.trim();
        } else if (sell) {
            // the button to sell lists every card, owned or not, with its exact market name
            button.href = multibuyUrl(new URL(sell.href).searchParams.getAll("items[]"));
        } else if (Array.from(top.querySelectorAll("a")).some((link) => /\/inventory\/?$/.test(new URL(link.href).pathname))) {
            // no card owned, so there is no button to sell: the names are looked up when the button is pressed
            const text = label.textContent;
            let busy = false;
            button.addEventListener("click", async function (event) {
                event.preventDefault();
                if (busy) {
                    return;
                }
                busy = true;
                label.textContent = "Checking the cards...";
                try {
                    const names = await findMarketNames();
                    if (names.length === 0) {
                        throw new Error("These cards are not on the market");
                    }
                    label.textContent = text;
                    location.assign(multibuyUrl(names));
                } catch (e) {
                    debugPrint(e);
                    label.textContent = e.message.replace(/\.$/, "") + ". Press to try again";
                }
                busy = false;
            });
        } else {
            return;
        }
        top.append(" ", button);
    }

    function addStyle() {
        const css = `
            #mbs_open { margin: 0 0 1em; }
            .mbs_button { border: 0; border-radius: 2px; padding: 8px 20px; font-size: 15px; cursor: pointer; color: #d2efa9; background: linear-gradient(to bottom, #a4d007 5%, #536904 95%); }
            .mbs_button:hover:enabled { color: #fff; }
            .mbs_button:disabled { opacity: .45; cursor: default; }
            .mbs_grey { color: #b8b6b4; background: #3d4450; }
            #mbs_dialog { box-sizing: border-box; width: 760px; max-width: 94vw; max-height: 92vh; overflow: auto; padding: 20px 24px; border: 1px solid #3d4450; background: #1b2838; color: #c6d4df; font-size: 14px; text-align: left; }
            #mbs_dialog::backdrop { background: rgba(0, 0, 0, .7); }
            #mbs_dialog h3 { margin: 0 0 14px; font-size: 22px; font-weight: normal; color: #fff; }
            #mbs_dialog p { margin: 6px 0; }
            #mbs_dialog p:empty { display: none; }
            #mbs_dialog label { cursor: pointer; }
            #mbs_dialog table { width: 100%; border-collapse: collapse; }
            #mbs_dialog th { padding: 6px 8px; text-align: left; font-weight: normal; color: #8f98a0; background: #16202d; }
            #mbs_dialog td { padding: 5px 8px; border-top: 1px solid #2a3a4d; }
            #mbs_dialog [hidden] { display: none; }
            .mbs_line { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 22px; margin: 8px 0; }
            .mbs_scroll { overflow-x: auto; margin: 12px 0; }
            #mbs_dialog .mbs_input { box-sizing: border-box; width: 120px; padding: 4px 6px; border: 1px solid #000; border-radius: 3px; background: #101822; color: #fff; }
            #mbs_dialog .mbs_small { width: 70px; }
            .mbs_off td { opacity: .5; }
            .mbs_status { color: #67c1f5; }
            .mbs_warning { color: #e5c07b; }
            .mbs_error { color: #ff7b6b; }
            #mbs_total { font-size: 16px; color: #fff; }
            #mbs_dialog summary { margin-top: 10px; cursor: pointer; color: #8f98a0; }
            .mbs_buttons { display: flex; justify-content: flex-end; gap: 10px; margin-top: 16px; }
        `;
        document.head.append(el("style", { textContent: css }));
    }

    //Main
    addBuyButton();
    const container = document.querySelector(".market_multibuy");
    if (container && !document.getElementById("mbs_open")) {
        addStyle();
        const open = el("button", { type: "button", id: "mbs_open", className: "mbs_button", textContent: "Buy card sets" });
        open.addEventListener("click", openDialog);
        const title = container.querySelector("h2");
        if (title) {
            title.after(open);
        } else {
            container.prepend(open);
        }
    }
})();
