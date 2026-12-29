# Company search

A search page over 600 made-up companies. It finds a company by name, old name or company
number, even with spelling mistakes, and helps you pick the right one when several share a name.

## The problem it solves

In this list, 132 names belong to more than one company. Finding "Manthan Logistics Private
Limited" is easy. Knowing which of the five you want is the hard part. So the page:

- **Groups companies that share an exact name** and gives each a plain line that tells it from
  the rest: "The only one in Karnataka", "The older of the two in Telangana".
- **Separates current names from old names.** Most old names in the list are also another
  company's current name, so results sit under "Has this name now" and "Had this name before".
- **Says how it read the search.** "4 companies for Lotusfield Packaging. You typed 'lotus feild pakaging'."
- **Never presents a guess as a match.** A mistyped company number shows the closest one, marks
  the character that differs, and tells you to check it.

## Run it

Needs Node 20 or newer. There is nothing to install.

```
npm start          # http://localhost:4173
npm test           # 17 tests
npm run measure    # accuracy on misspelt names
```

The site is plain files with no build step. Any static host can serve this folder as it is.

## How the parts connect

```
companies.csv -> companies.js   reads and checks the list
                     |
text typed ---> search.js       finds and ranks (uses words.js to compare words)
                     |
                tell-apart.js   writes the line that separates same-name companies
                     |
                results.js      draws messages and companies
app.js connects these to the search box, filters and address bar
```

The search has no page code in it, so it can be tested and measured on its own.

**One example, "vasundara kemicals":**

1. `words.js` compares each typed word with the words in the list. "vasundara" sounds the same as
   Vasundhra, and "kemicals" the same as Chemicals.
2. `search.js` keeps the companies where every typed word matches something: name, old name,
   state, status, year or number. Rare words count for more than common ones.
3. All five results share one name, so `tell-apart.js` writes a line for each.
4. `results.js` says "5 companies for Vasundhra Chemicals. You typed 'vasundara kemicals'."

## Decisions

| Chose | Instead of | Why |
| --- | --- | --- |
| Search in the browser | A server and database | 600 rows are 61 KB. Results appear as you type and nothing can go down. For millions of companies this would move to a server. |
| Own word matching | A fuzzy search library | A library gives a score but cannot say why. This one knows "Pvt Ltd" is noise and "ph" sounds like "f". |
| Every word must match | Showing loosely similar names | "Tata Steels" should say no match, not list 68 other steel companies. |
| Same-name groups | One flat list | People need to choose between lookalikes, not only find them. |
| No framework | React | One page and a few states. Fewer parts to load, update and explain. |

## How well it works

`npm run measure` misspells every word of all 260 different names, in six ways, and counts how
often the right name still comes first.

| Mistake | This search | Plain "contains" search |
| --- | --- | --- |
| Missing letter | 100% | 0% |
| Swapped letters | 100% | 0% |
| Neighbouring key | 99.6% | 0% |
| Doubled letter | 100% | 0% |
| Spelt by sound | 100% | 23.5% |
| No spaces | 100% | 0% |

These mistakes are generated and this list uses few different words, so expect lower numbers on
real names and real typing. The one miss is "indrayami indra" for Indrayani Infra.

## Limits

- English letters only. Typing in Hindi shows a message saying so.
- It knows states, not cities. "Hyderabad" is reported as not matched.
- The font comes from Google Fonts. Without it, the page uses the device's own font.
