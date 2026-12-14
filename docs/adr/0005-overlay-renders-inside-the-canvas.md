# The Overlay renders inside the Canvas, in a shadow DOM

Selection outlines, the floating toolbar, "+" buttons, Placeholders and validation badges are injected by the Bridge into a shadow root inside the iframe, rather than drawn by the admin over the iframe from reported element rectangles. Positions stay exact through scrolling, sticky headers and animations with no measurement sync loop, and the shadow DOM isolates site CSS and Overlay CSS from each other. The cost is that Overlay code ships in the frontend package — mitigated by lazy-loading it only when the Bridge is active.
