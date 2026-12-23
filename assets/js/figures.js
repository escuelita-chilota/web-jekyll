/* Turns the images of a post into figures, with the alt text as the caption,
   so a post is written with plain Markdown images. An image inside a link, such
   as a sheet that opens its PDF, gets its caption linked too. */
(function () {
  "use strict";

  document.querySelectorAll(".post-body p img, .post-body td img").forEach(function (img) {
    var link = img.closest("a");
    var media = link || img;
    var block = media.parentElement;
    if (!img.alt || !/^(P|TD)$/.test(block.tagName) || block.firstElementChild !== media) return;

    // Only a credit in <small> may share the paragraph with its image.
    var rest = Array.from(block.childNodes).filter(function (node) {
      return node !== media && node.textContent.trim();
    });
    if (rest.some(function (node) { return node.nodeName !== "SMALL"; })) return;

    var figure = document.createElement("figure");
    var caption = document.createElement("figcaption");
    var text = link ? link.cloneNode(false) : document.createElement("span");
    text.textContent = img.alt;
    caption.append(text);
    rest.forEach(function (node) { caption.append(" ", node); });

    if (block.tagName === "TD") {
      block.append(figure);
    } else {
      figure.className = block.className;
      block.replaceWith(figure);
    }
    figure.append(media, caption);
  });
})();
