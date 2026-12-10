
# The Convert Garden

**MAT 236 — Computational Systems for Visual Art and Design | Fall 2026**  
Manami Nakagawa

![The Convert Garden — Drawing Mode Demo](canvas/img/mat236-main-demo.gif)


[Final Project Presentation Slide](https://docs.google.com/presentation/d/1i-mnxYx4zKHsXD-dwwyiUskzBBbhX42N6dJ0aDCsFKs/edit?usp=sharing)


## Table of Contents

- [Project Description & Reflection](#project-description--reflection)
- [How to Run](#how-to-run)
- [References and Inspiration](#references-and-inspiration)
- [Demo Video](#demo-video)

## Project Description & Reflection

### Concept and Original Goal

*The Convert Garden* is an interactive generative artwork that turns traces of everyday creative activity into a gradually growing digital garden. Its starting point was a simple question: **What counts as growth?** When we make a drawing, presentation, or paper, we tend to focus on the final product. However, much of the work happens in less visible moments: pausing to think, changing direction, revising something, or returning after a break. I wanted to give those moments a visual presence, without judging whether they were efficient or successful.

I chose a garden as the metaphor because plants make growth visible over time. A flower does not have to appear immediately for something to be happening.

### First Prototype: Drawing Mode

#### How to Run

```bash
cd assignments/finalproject/canvas
npm ci
npm start
```

![The Convert Garden — Drawing Mode Demo](canvas/img/demo-flower.gif)


My original proposal focused on freehand drawing. I built an interface with two canvases: a visible drawing surface and a second canvas showing the generative garden. The drawing was deliberately open-ended. Users could choose colors and brush sizes, erase, undo, and finish their drawing. Meanwhile, the garden responded to their actions rather than reproducing the exact picture they made.

I mapped different actions to botanical changes. Drawing contributed to flowers and growth, pauses produced curling or spiral stems, and undoing could create buds or alternative growth.

Once I had completed the basic interaction, though, I started to get bored with it myself. The interface worked, but I was not convinced that people would want to keep drawing just to generate another flower. Drawing was also a strangely narrow context for a project about everyday effort. This became the first major change in the concept.

### Expanding the Context: Activity Monitoring

I began exploring an ambient version of the garden: something that could run in a separate window or on a second display while I continued my normal work. Instead of asking for a special drawing task, this version focuses on activity in the browser, particularly the tools I often use for research and coursework, such as Overleaf, slide editors, spreadsheets, and digital libraries.

The interaction rules are intentionally simple. Starting work produces a stem and bud; after a set number of typing signals, a flower can open; a pause of around five seconds causes a growing tip to curl; and resuming activity can generate another branch. These mappings are artistic choices, not claims that typing indicates progress or pausing indicates reflection. Their purpose is to let the garden respond to the rhythm of work, including its interruptions.

I also became interested in persistence: rather than resetting after every session, the garden could accumulate plants over days, somewhat like a digital companion.

### Visual Experiments and Rendering Techniques


![Flower comparison](image.png)

The second major challenge was the visual quality of the flowers. I initially assumed that using 3D geometry would naturally lead to more beautiful results. In the Drawing Mode, I used Three.js to assemble flowers from curved petal meshes arranged around a center. Lighting and materials provided their depth, and the blooming animation mainly rotated and scaled existing petals.

The results were recognizable as flowers, but often felt repetitive, rigid, or too much like conventional 3D objects. I tried different forms, including broad ribbon-like structures, but some experiments made the garden look more artificial rather than more organic. Increasing the number of flowers or the complexity of the geometry did not necessarily improve the composition.

For the newer monitoring experiments, I explored a custom Canvas 2D renderer. The petals still begin as mathematically defined curved surfaces, but their length, width, orientation, folding, and curl can be controlled individually. Instead of only rotating finished petals, the renderer changes these parameters during blooming so the petal geometry itself evolves. It also calculates aspects of shading, overlap, transparency, and surface details such as fine veins. To keep the animation responsive, the implementation uses lower detail during motion and reuses rendered images of completed flowers when possible.

Leonardo Solaas's *Delirium Blooms* was a useful visual and conceptual reference, especially its separation of larger structures from fine detail. My own implementation does not reproduce its particle system; it explores a different way to combine curved petal surfaces with detailed marks.

One of my main lessons was that 3D is not automatically more beautiful than 2D. The custom 2D approach suited the visual direction I wanted better in these experiments, but that is not a general technical advantage of Canvas over Three.js. What mattered was how much control I had over silhouettes, variation, rendering, and the timing of growth.

### Outcome, Limitations, and Future Work

The project evolved from a drawing-based generative tool into a broader exploration of an ambient garden that can grow alongside creative activity. The drawing prototype remains an important part of the project, while the browser-monitoring direction experiments with a less intrusive way to provide input. The visual experiments also helped me develop a more expressive blooming process. At the same time, the garden still does not fully match the complexity and richness of the imagery I originally imagined.

There are several limitations. Keyboard and mouse signals are only rough proxies for activity; they cannot tell whether someone is thinking, making meaningful progress, or struggling. Browser monitoring also covers only part of a person's work. More importantly, I have not evaluated whether the garden actually improves motivation or appreciation of creative effort.

For future work, I would like to support longer-term growth, improve the variation and composition of the generated plants, and explore activity sources beyond the browser.

During discussions with Tobias and the in-class critique, I received suggestions such as allowing plants to wither over time or giving users the ability to add leaves. I decided not to implement the withering feature because my original intention was to visualize forms of growth that often go unnoticed. I didn't want the garden to punish users for being inactive, since pauses and periods without visible progress are also part of the creative process.

However, while writing this reflection, I started to reconsider that decision. If I think of withering not as a failure or punishment, but as another natural part of growth, perhaps it could add another layer of meaning to the artwork. It might be interesting to explore how decay, renewal, and growth could coexist in the garden.

I am also interested in a future user study inspired by projects such as *Tamagotchi* and *UbiFit Garden*: **Could watching a garden grow make people more willing to return to their creative work?** I would want to distinguish genuine enjoyment of the work from the external motivation of collecting flowers.


Finally, the title is a wordplay on *Covent Garden* in London. I spent my undergraduate years in the UK, including the COVID period, and sometimes walked alone around that area. I like the thought that during those quiet, apparently uneventful periods, something might still have been growing in the background. That personal association is what I wanted to carry into *The Convert Garden*.

## How to Run

```bash
cd assignments/finalproject/monitoring
npm ci
npm start
```

## References and Inspiration

- Consolvo, S., et al. (2008). *Activity Sensing in the Wild: A Field Trial of UbiFit Garden*. CHI 2008. https://dl.acm.org/doi/10.1145/1357054.1357335
- Bandai. *Tamagotchi* (1996). Digital pet and long-term nurturing concept.
- Solaas, L. *Delirium Blooms*. https://solaas.com.ar/txt/blooms/

# demo video

<video src="canvas/img/demo.mp4" controls></video>

[Open the demo video](canvas/img/demo.mp4)
