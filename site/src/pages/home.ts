/** Home page: hero passage, the loudness fact, validation and the write-up timeline. */

import "../styles.css";
import { VALIDATION } from "../content";
import { loadSamples } from "../recordings/samples";
import { kpisView, loudnessFactView, stripView, timelineView, validationPanelView } from "../render/homeViews";
import { requireElement } from "./dom";

requireElement("#fact", HTMLElement).innerHTML = loudnessFactView();
requireElement("#kpis", HTMLElement).innerHTML = kpisView(VALIDATION);
requireElement("#validation", HTMLElement).innerHTML = validationPanelView(VALIDATION);
requireElement("#timeline", HTMLOListElement).innerHTML = timelineView();

const strip = requireElement("#strip", HTMLElement);
loadSamples()
  .then((samples) => {
    const first = samples[0];
    if (first !== undefined) strip.innerHTML = stripView(first);
  })
  .catch(() => {
    strip.innerHTML = `<p class="tsstrip-h">The sample passage could not be loaded. <a href="/try/">Try a recording</a> instead.</p>`;
  });
