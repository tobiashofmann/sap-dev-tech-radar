/*!
 * converter
 * Copyright(c) 2024 Tobias Hofmann
 * Apache Licensed
 */
'use strict';

import fs from 'node:fs'
import type { Definition, EntrySummary, LegacyConfig, LegacyEntry, Quadrant, ReleaseHistoryEntry, Ring } from './types.d.ts'

/** A technology waiting to be listed on old/deprecated.html. */
interface DeprecatedItem {
  title: string;
  quadrant: Quadrant;
  since: string | undefined;
  link: string;
}

/** Lookup for resolving `related` ids. */
type EntryLookup = Record<string, EntrySummary>;

// config file for tech radar
let configJson = createConfigJson();

// list for deprecated technologies
let deprecatedList: DeprecatedItem[] = [];

const VALID_RINGS: readonly string[] = ["ADOPT", "USE", "HOLD", "STOP", "DEPRECATED"];
const VALID_QUADRANTS: readonly string[] = ["Tools", "Frameworks", "UI", "Technology"];

// Tags a [page] text (description, reason, recommendation) may use on the
// generated legacy pages - attribute-less formatting only. Mirrors the
// app's allow-list (app/src/sanitize.ts) except for <a>: a link needs an
// attribute, and nothing with attributes is let through here; references
// belong in [links] instead.
const RICH_TEXT_TAGS = ["br", "b", "i", "em", "strong", "ul", "ol", "li"];
const RICH_TEXT_TAG_PATTERN = new RegExp(`&lt;(/?)(${RICH_TEXT_TAGS.join("|")})\\s*(/?)&gt;`, "gi");

/**
 * Escapes a value for use as HTML text or inside a quoted HTML attribute.
 * definitions/**\/*.toml content is reviewed, but that review is a content
 * check, not a security review - and the generated pages are published on
 * the same origin as the Vue app (radar/old/, see publish-old.ts), so
 * nothing from a TOML file may reach them as markup unchecked.
 * An already-written character reference (&amp;, &#39;, ...) is kept as it
 * is rather than escaped a second time.
 */
function escapeHtml(value: unknown): string {
  return String(value === undefined || value === null ? "" : value)
    .replace(/&(?!(?:[a-zA-Z][a-zA-Z0-9]*|#[0-9]+|#x[0-9a-fA-F]+);)/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * Renders a [page] text that may contain simple formatting (in practice
 * <br>/<br/> line breaks): everything is escaped first, then exactly the
 * attribute-less tags in RICH_TEXT_TAGS are turned back into markup. Any
 * other tag, and any tag carrying attributes, stays visible as text
 * instead of being interpreted by the browser.
 */
function renderRichText(value: unknown): string {
  return escapeHtml(value).replace(RICH_TEXT_TAG_PATTERN, (match: string, open: string, tag: string, close: string) => `<${open}${tag.toLowerCase()}${close}>`);
}

/**
 * Validates one parsed definitions/**\/*.toml file: the [page]/[config]
 * tables exist, ring/quadrant are one of the exact allowed values, a
 * DEPRECATED entry carries a well-formed `since`, and every [links]
 * value is an http(s) URL. Pure (no I/O, no module
 * state), so index.ts can run it over every entry up front - before any
 * output file is written, for the legacy site and the Vue app's
 * radar/data.json alike - and createCONFIG() still calls it itself.
 * Only the rules above are checked - the remaining fields of
 * Definition are taken on trust.
 *
 * @param input parsed TOML
 * @param filename
 * @throws {Error} describing the first rule the entry breaks
 */
function validateEntry(input: unknown, filename: string): asserts input is Definition {
  const parsed = input as Record<string, unknown> | null | undefined;
  for (const table of ["page", "config"]) {
    if (!parsed || typeof parsed[table] !== "object" || parsed[table] === null) {
      throw new Error(`"${filename}": missing [${table}] table`);
    }
  }
  const tomlAsJson = input as Definition;

  // getQuadrant/getRing silently default to 0 for an unrecognized value,
  // so a typo like ring = "Adopt" would otherwise be mis-filed without
  // any error - validate against the exact allowed set first.
  if (!VALID_RINGS.includes(tomlAsJson.config.ring)) {
    throw new Error(`"${filename}": ring "${tomlAsJson.config.ring}" must be one of ${VALID_RINGS.join(", ")}`);
  }
  if (!VALID_QUADRANTS.includes(tomlAsJson.config.quadrant)) {
    throw new Error(`"${filename}": quadrant "${tomlAsJson.config.quadrant}" must be one of ${VALID_QUADRANTS.join(", ")}`);
  }

  if (tomlAsJson.config.ring === "DEPRECATED") {
    const since = tomlAsJson.config.since;
    if (!/^\d{4}-(06|12)$/.test(String(since))) {
      throw new Error(`"${filename}": since "${since}" must match YYYY-06 or YYYY-12 (e.g. "2026-06")`);
    }
  }

  // [links] values end up as href attributes, on the legacy pages and in
  // the Vue app alike - anything but a plain web link (e.g. javascript:)
  // must not get that far.
  for (const [name, url] of Object.entries(tomlAsJson.links || {})) {
    if (typeof url !== "string" || !/^https?:\/\//i.test(url)) {
      throw new Error(`"${filename}": link "${name}" must be an http(s) URL, got "${url}"`);
    }
  }
}

/**
 * convert toml to JSON
 * @param tomlAsJson parsed TOML, validated here
 * @param filename
 */
function createCONFIG(tomlAsJson: unknown, filename: string): void {

  validateEntry(tomlAsJson, filename);

  // add to deprecated list if ring is DEPRECATED
  if (tomlAsJson.config.ring === "DEPRECATED") {
    const since = tomlAsJson.config.since;
    deprecatedList.push({
      title: tomlAsJson.config.label,
      quadrant: tomlAsJson.config.quadrant,
      since: since,
      link: "./html/" + filename + ".html"
    });
  }
  else {
    configJson.entries.push(json2config(tomlAsJson, filename));
    //console.log(configJson);

    // write config json to file. Needed by tech radar web app
    writeConfigJson2File(configJson);
  }

}

/**
 * convert toml to HTML
 * @param tomlAsJson
 * @param filename
 * @param entryByFilename lookup for resolving `related` ids
 * @param releaseHistory this technology's ring per past release, oldest first
 */
function createHTML(tomlAsJson: Definition, filename: string, entryByFilename?: EntryLookup, releaseHistory?: ReleaseHistoryEntry[]): void {

  let htmltemplate = loadHtmlTemplate();
  if (htmltemplate === -1) {
    // loadHtmlTemplate() already logged the underlying read error; without
    // the template no detail page can be written, which must fail the
    // build instead of silently producing a site without detail pages
    throw new Error(`"${filename}": could not load template/template.html, no detail page written`);
  }
  writeHtmlToFile(tomlAsJson, htmltemplate, filename, entryByFilename, releaseHistory);
  //console.log(htmltemplate);
}


  /**
   * Renders and writes a technology's detail page to old/html/<filename>.html
   * @param tomlAsJson parsed TOML
   * @param htmltemplate the loaded HTML template, or -1 if it could not be read (see loadHtmlTemplate())
   * @param filename
   * @param entryByFilename lookup for resolving `related` ids
   * @param releaseHistory this technology's ring per past release, oldest first
   */
  function writeHtmlToFile(tomlAsJson: Definition, htmltemplate: string | -1, filename: string, entryByFilename?: EntryLookup, releaseHistory?: ReleaseHistoryEntry[]): void {

    if (htmltemplate !== -1) {

        const html = conv2html(tomlAsJson, htmltemplate, filename, entryByFilename, releaseHistory);
        //console.log(html);

        const path = "./old/html/" + filename + ".html";
        fs.writeFileSync(path, html);
    }
  }


  /**
   * Replaces every %placeholder% in the HTML template with this
   * technology's data.
   * @param tomlAsJson parsed TOML
   * @param htmltemplate the loaded HTML template
   * @param filename
   * @param entryByFilename lookup for resolving `related` ids
   * @param releaseHistory this technology's ring per past release, oldest first
   * @returns the rendered HTML
   */
  function conv2html(tomlAsJson: Definition, htmltemplate: string, filename: string, entryByFilename?: EntryLookup, releaseHistory?: ReleaseHistoryEntry[]): string {
    //console.log(tomlAsJson);
    //console.log(htmltemplate);

    // Every value from the TOML file is escaped before it goes into the
    // page (see escapeHtml()); the three long texts may keep their simple
    // formatting tags (see renderRichText()).
    htmltemplate = replacePlaceholder(htmltemplate, "%title%", escapeHtml(tomlAsJson.page.title));
    htmltemplate = replacePlaceholder(htmltemplate, "%description%", renderRichText(tomlAsJson.page.description));
    htmltemplate = replacePlaceholder(htmltemplate, "%reason%", renderRichText(tomlAsJson.page.reason));
    htmltemplate = replacePlaceholder(htmltemplate, "%recommendation%", renderRichText(tomlAsJson.page.recommendation || tomlAsJson.page.reason));
    htmltemplate = replacePlaceholder(htmltemplate, "%support%", escapeHtml(tomlAsJson.page.support));
    htmltemplate = replacePlaceholder(htmltemplate, "%quadrant%", escapeHtml(tomlAsJson.config.quadrant));
    htmltemplate = replacePlaceholder(htmltemplate, "%ring%", escapeHtml(tomlAsJson.config.ring));
    htmltemplate = replacePlaceholder(htmltemplate, "%trend%", escapeHtml(tomlAsJson.config.trend));
    htmltemplate = replacePlaceholder(htmltemplate, "%related%", renderRelated(tomlAsJson, filename, entryByFilename));
    htmltemplate = replacePlaceholder(htmltemplate, "%releasehistory%", renderReleaseHistory(tomlAsJson, releaseHistory));

    switch (tomlAsJson.config.trend) {
      case "positive":
        htmltemplate = replacePlaceholder(htmltemplate, "%trendimage%", "../bootstrap/graph-up-arrow.svg");
        break;
      case "negative":
        htmltemplate = replacePlaceholder(htmltemplate, "%trendimage%", "../bootstrap/graph-down-arrow.svg");
        break;
      case "stable":
        htmltemplate = replacePlaceholder(htmltemplate, "%trendimage%", "../bootstrap/arrow-right.svg");
        break;
      default:
        htmltemplate = replacePlaceholder(htmltemplate, "%trendimage%", "../bootstrap/stop-fill.svg");
        break;
    }

    let links = "";
    for (let name in tomlAsJson.links) {
        //links += "<li><a href='" +tomlAsJson.links[name]+ "'>" +name+ "</a></li>";
        links += "<a href='" +escapeHtml(tomlAsJson.links![name])+ "' class='list-group-item list-group-item-action link-primary'>" +escapeHtml(name)+ "</a>";

    }
    htmltemplate = replacePlaceholder(htmltemplate, "%references%", links);

    // replace color based on ring
    htmltemplate = replacePlaceholder(htmltemplate, "%color%", getReplaceColor(tomlAsJson.config.ring));

    return htmltemplate;
  }

  /**
   * Renders the curated "related technologies" list, resolving each
   * configured id (a filename under definitions/) to its title/quadrant/ring.
   * @param tomlAsJson
   * @param filename
   * @param entryByFilename
   */
  function renderRelated(tomlAsJson: Definition, filename: string, entryByFilename?: EntryLookup): string {
    const relatedIds = tomlAsJson.config.related || [];
    let html = "";
    relatedIds.forEach((id) => {
      const related = entryByFilename && entryByFilename[id];
      if (!related) {
        throw new Error(`"${filename}": related id "${id}" does not match any definitions/**/*.toml filename`);
      }
      html += "<a href='./" +escapeHtml(encodeURIComponent(id))+ ".html' class='list-group-item list-group-item-action link-primary'>" +escapeHtml(related.title)+ " (" +escapeHtml(related.quadrant)+ ", " +escapeHtml(related.ring)+ ")</a>";
    });
    return html;
  }

  /**
   * Renders the ring-history timeline: one entry per past release this
   * technology was already published in, plus the current (unreleased) ring.
   * @param tomlAsJson
   * @param releaseHistory oldest first
   */
  function renderReleaseHistory(tomlAsJson: Definition, releaseHistory?: ReleaseHistoryEntry[]): string {
    let html = "";
    (releaseHistory || []).forEach(({ release, ring }) => {
      html += "<li class='list-group-item'>" +escapeHtml(release)+ ": <b>" +escapeHtml(ring)+ "</b></li>";
    });
    html += "<li class='list-group-item'>current: <b>" +escapeHtml(tomlAsJson.config.ring)+ "</b></li>";
    return html;
  }

  /**
   * Maps a ring to the Bootstrap color class used to highlight it on a
   * technology's detail page.
   * @param ring
   * @returns the Bootstrap class, a neutral one for a ring with no mapped color (e.g. DEPRECATED)
   */
  function getReplaceColor(ring: Ring): string {
      const bootstrapColor: Partial<Record<Ring, string>> = {
        ADOPT: "text-bg-success",
        USE: "text-bg-primary",
        HOLD: "text-bg-warning",
        STOP: "text-bg-danger"
      };
      return bootstrapColor[ring] ?? "text-bg-secondary";
  }

  /**
   * Replaces placeholder in htmltemplate with value
   *
   * @param htmltemplate html template with placeholder
   * @param placeholder e.g. %title%
   * @param value value to be inserted, already escaped/rendered for HTML by the caller
   * @returns htmlplaceholder with replaced text
   */
  function replacePlaceholder(htmltemplate: string, placeholder: string, value: string | undefined): string {
    // a replacer function, not the value itself: a plain string would have
    // "$&", "$1", "$$" etc. in the content interpreted as replacement patterns
    return htmltemplate.replaceAll(placeholder, () => String(value));
  }

  /**
   * Load HTML template file
   * @returns the template's content, or -1 if it could not be read
   */
  function loadHtmlTemplate(): string | -1 {
    try {
        const path = "./template/template.html";
        const htmlTemplate = fs.readFileSync(path, 'utf8');
        //console.log(htmlTemplate);
        return htmlTemplate;
    } catch (err) {
        console.error(err);
        return -1;
    }
  }


/**
 * The current release label, "YYYY-MM", always from the UTC date so it
 * doesn't depend on the machine's time zone.
 * @param now
 */
function currentYearMonth(now: Date = new Date()): string {
  return now.getUTCFullYear() + "-" + String(now.getUTCMonth() + 1).padStart(2, "0");
}


/**
 * Create base config JSON
 * Automatically sets the date value to current Year and Month
 */
function createConfigJson(): LegacyConfig {
  let configJson: LegacyConfig = {
      "date": currentYearMonth(),
      "entries": []
  }
  return configJson;
}


/**
 * Writes the in-memory config JSON (built up across all non-DEPRECATED
 * entries processed so far) to old/config.json.
 * @param configJson
 */
function writeConfigJson2File(configJson: LegacyConfig): void {
  const path = "./old/config.json";

  fs.writeFileSync(path, JSON.stringify(configJson));
}


  /**
   * Maps a parsed TOML entry's [config] table to the legacy D3 radar's
   * int-indexed shape, e.g.:
   *   [config]
   *   label = "ADT"
   *   ring = "USE"
   *   quadrant = "Tools"
   *   active = true
   *   moved = 0
   *   link = "./detail.html"
   * @param data parsed TOML
   * @param filename
   */
    function json2config(data: Definition, filename: string): LegacyEntry {
      const url = "./html/" + filename + ".html";
      let config = {
          "quadrant": getQuadrant(data.config.quadrant),
          "ring": getRing(data.config.ring),
          "label": data.config.label,
          "active": data.config.active,
          "moved": data.config.moved,
          "link": url
      }
      //console.log(config);
      return config;
    }


  /**
   * Retrieve the correct quadrant
   *
   * "Tools" - 0
   * "Frameworks" - 1
   * "UI" - 2
   * "Technology" - 3
   * @param value Quadrant as string
   * @returns quadrant as int
   */
  function getQuadrant(value: string): number {
    switch (value) {
        case "Tools":
            return 0;
        case "Frameworks":
            return 1;
        case "UI":
            return 2;
        case "Technology":
            return 3;
        default:
            return 0;
    }
  }

  /**
   * Retrieve the correct ring
   *
   * "ADOPT" - 0
   * "USE" - 1
   * "HOLD" - 2
   * "STOP" - 3
   * "DEPRECATED" - 4 (for completeness, though not used in radar)
   * @param value Ring as string
   * @returns ring as int
   */
  function getRing(value: string): number {
    switch (value) {
        case "ADOPT":
            return 0;
        case "USE":
            return 1;
        case "HOLD":
            return 2;
        case "STOP":
            return 3;
        case "DEPRECATED":
            return 4;
        default:
            return 0;
    }
  }


/**
 * Create the deprecated technologies page
 */
function createDeprecatedPage(): void {
  const path = "./old/deprecated.html";
  let html = fs.readFileSync(path, 'utf8');

  let tableRows = "";
  deprecatedList.forEach(item => {
    tableRows += `<tr>
      <td><a href="${escapeHtml(item.link)}">${escapeHtml(item.title)}</a></td>
      <td>${escapeHtml(item.quadrant)}</td>
      <td class="text-end">${escapeHtml(item.since)}</td>
    </tr>\n`;
  });

  // replace the tbody content
  const tbodyRegex = /<tbody id="deprecated-table-body">[\s\S]*?<\/tbody>/;
  const newTbody = `<tbody id="deprecated-table-body">
    ${tableRows}
  </tbody>`;
  // replacer function for the same reason as in replacePlaceholder()
  html = html.replace(tbodyRegex, () => newTbody);

  fs.writeFileSync(path, html);
}

/**
 * Module exports.
 * @public
 */
export {currentYearMonth, getReplaceColor, createCONFIG, createHTML, createDeprecatedPage, json2config, validateEntry, escapeHtml, renderRichText}
