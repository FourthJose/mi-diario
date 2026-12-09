/**
 * Divide HTML sanitizado en múltiples páginas que caben dentro de (width × height)
 * usando medición real del DOM fuera de pantalla, preservando etiquetas inline y listas.
 */

function collectTextBoundaries(rootNode) {
  const units = [];
  const doc = rootNode.ownerDocument;
  const walker = doc.createTreeWalker(rootNode, NodeFilter.SHOW_TEXT, null);
  let textNode;
  while ((textNode = walker.nextNode())) {
    const val = textNode.nodeValue || '';
    const regex = /\S+\s*|\s+/g;
    let match;
    while ((match = regex.exec(val)) !== null) {
      units.push({
        node: textNode,
        start: match.index,
        end: match.index + match[0].length
      });
    }
  }
  return units;
}

function buildRangeSliceHtml(containerEl, fromUnit, toUnit, mode) {
  const doc = containerEl.ownerDocument;
  const clone = containerEl.cloneNode(false);
  const range = doc.createRange();

  if (mode === 'prefix') {
    range.setStartBefore(containerEl.firstChild || containerEl);
    if (containerEl.firstChild) {
      range.setStart(containerEl, 0);
    }
    range.setEnd(toUnit.node, toUnit.end);
    clone.appendChild(range.cloneContents());
    return clone;
  }

  range.setStart(fromUnit.node, fromUnit.start);
  range.setEnd(containerEl, containerEl.childNodes.length);
  clone.appendChild(range.cloneContents());
  return clone;
}

function isNodeVisuallyEmpty(node) {
  if (!node) return true;
  if (node.nodeType === Node.TEXT_NODE) {
    return !(node.nodeValue || '').trim();
  }
  if (node.nodeType === Node.ELEMENT_NODE) {
    const tag = node.tagName;
    if (tag === 'HR' || tag === 'BR' || tag === 'IMG') return false;
    return !(node.textContent || '').trim() && !node.querySelector('hr, img');
  }
  return true;
}

function splitLongBlock(sourceEl, measureEl, maxHeight, pages) {
  let remaining = sourceEl.cloneNode(true);
  let safety = 0;

  while (remaining && !isNodeVisuallyEmpty(remaining) && safety < 200) {
    safety += 1;
    measureEl.innerHTML = '';
    measureEl.appendChild(remaining.cloneNode(true));
    if (measureEl.scrollHeight <= maxHeight + 1) {
      measureEl.innerHTML = '';
      return remaining;
    }

    const units = collectTextBoundaries(remaining);
    if (units.length <= 1) {
      // Elemento indivisible (por ej. un bloque <pre> o palabra gigante): va en su propia página
      pages.push(remaining.outerHTML);
      measureEl.innerHTML = '';
      return null;
    }

    let low = 0;
    let high = units.length - 1;
    let bestIdx = -1;

    while (low <= high) {
      const mid = Math.floor((low + high) / 2);
      const prefixEl = buildRangeSliceHtml(remaining, null, units[mid], 'prefix');
      measureEl.innerHTML = '';
      measureEl.appendChild(prefixEl);
      if (measureEl.scrollHeight <= maxHeight + 1) {
        bestIdx = mid;
        low = mid + 1;
      } else {
        high = mid - 1;
      }
    }

    if (bestIdx < 0) {
      // Ni el primer token cabe; forzamos al menos 1 token para garantizar progreso
      bestIdx = 0;
    }

    const fittedPrefix = buildRangeSliceHtml(remaining, null, units[bestIdx], 'prefix');
    if (!isNodeVisuallyEmpty(fittedPrefix)) {
      pages.push(fittedPrefix.outerHTML);
    }

    if (bestIdx + 1 >= units.length) {
      measureEl.innerHTML = '';
      return null;
    }

    remaining = buildRangeSliceHtml(remaining, units[bestIdx + 1], null, 'suffix');
  }

  measureEl.innerHTML = '';
  return null;
}

function splitListNode(listNode, measureEl, maxHeight, pages) {
  const isOrdered = listNode.tagName === 'OL';
  let nextStart = isOrdered ? Number(listNode.getAttribute('start')) || 1 : 1;
  const items = Array.from(listNode.children).filter((ch) => ch.tagName === 'LI');

  const createListShell = (startNum) => {
    const shell = listNode.cloneNode(false);
    if (isOrdered && startNum > 1) {
      shell.setAttribute('start', String(startNum));
    } else if (isOrdered) {
      shell.removeAttribute('start');
    }
    return shell;
  };

  let currentList = measureEl.lastElementChild;
  if (!currentList || currentList.tagName !== listNode.tagName) {
    currentList = createListShell(nextStart);
    measureEl.appendChild(currentList);
  }

  for (const li of items) {
    const liClone = li.cloneNode(true);
    currentList.appendChild(liClone);

    if (measureEl.scrollHeight <= maxHeight + 1) {
      nextStart += 1;
      continue;
    }

    currentList.removeChild(liClone);

    if (!isNodeVisuallyEmpty(currentList)) {
      pages.push(measureEl.innerHTML);
    } else if (measureEl.childNodes.length > 1) {
      measureEl.removeChild(currentList);
      pages.push(measureEl.innerHTML);
    }

    measureEl.innerHTML = '';
    currentList = createListShell(nextStart);
    measureEl.appendChild(currentList);
    currentList.appendChild(liClone);

    if (measureEl.scrollHeight <= maxHeight + 1) {
      nextStart += 1;
      continue;
    }

    // Un único <li> supera toda la página: partir su contenido en párrafos o bloques dentro de <li>
    currentList.removeChild(liClone);
    measureEl.innerHTML = '';

    const tempContainer = liClone.cloneNode(true);
    const units = collectTextBoundaries(tempContainer);
    if (units.length <= 1) {
      const singleShell = createListShell(nextStart);
      singleShell.appendChild(liClone);
      pages.push(singleShell.outerHTML);
      nextStart += 1;
      currentList = createListShell(nextStart);
      measureEl.appendChild(currentList);
      continue;
    }

    let remLi = tempContainer;
    let guard = 0;
    while (remLi && !isNodeVisuallyEmpty(remLi) && guard < 150) {
      guard += 1;
      const testShell = createListShell(nextStart);
      testShell.appendChild(remLi.cloneNode(true));
      measureEl.innerHTML = '';
      measureEl.appendChild(testShell);
      if (measureEl.scrollHeight <= maxHeight + 1) {
        currentList = testShell;
        remLi = null;
        break;
      }

      const liUnits = collectTextBoundaries(remLi);
      if (liUnits.length <= 1) {
        pages.push(testShell.outerHTML);
        measureEl.innerHTML = '';
        remLi = null;
        break;
      }

      let low = 0;
      let high = liUnits.length - 1;
      let best = 0;
      while (low <= high) {
        const mid = Math.floor((low + high) / 2);
        const prefixLi = buildRangeSliceHtml(remLi, null, liUnits[mid], 'prefix');
        const shell = createListShell(nextStart);
        shell.appendChild(prefixLi);
        measureEl.innerHTML = '';
        measureEl.appendChild(shell);
        if (measureEl.scrollHeight <= maxHeight + 1) {
          best = mid;
          low = mid + 1;
        } else {
          high = mid - 1;
        }
      }

      const prefixLi = buildRangeSliceHtml(remLi, null, liUnits[best], 'prefix');
      const shell = createListShell(nextStart);
      shell.appendChild(prefixLi);
      pages.push(shell.outerHTML);
      measureEl.innerHTML = '';

      if (best + 1 >= liUnits.length) {
        remLi = null;
      } else {
        remLi = buildRangeSliceHtml(remLi, liUnits[best + 1], null, 'suffix');
      }
    }

    nextStart += 1;
    if (measureEl.childNodes.length === 0) {
      currentList = createListShell(nextStart);
      measureEl.appendChild(currentList);
    }
  }
}

export function paginateHtmlToPages(
  sanitizedHtml,
  { width, height, className = 'rich-content' } = {}
) {
  const raw = String(sanitizedHtml || '').trim();
  if (!raw) return [];
  if (typeof document === 'undefined' || typeof DOMParser === 'undefined' || width <= 0 || height <= 0) {
    return [raw];
  }

  const parsed = new DOMParser().parseFromString(raw, 'text/html');
  const topNodes = Array.from(parsed.body.childNodes).filter((node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      return Boolean((node.nodeValue || '').trim());
    }
    return node.nodeType === Node.ELEMENT_NODE;
  });

  if (topNodes.length === 0) return [];

  const measureEl = document.createElement('div');
  measureEl.className = className;
  measureEl.style.position = 'fixed';
  measureEl.style.left = '-99999px';
  measureEl.style.top = '0';
  measureEl.style.visibility = 'hidden';
  measureEl.style.pointerEvents = 'none';
  measureEl.style.width = `${Math.max(120, Math.floor(width))}px`;
  measureEl.style.boxSizing = 'border-box';
  measureEl.style.margin = '0';
  measureEl.style.padding = '0';
  document.body.appendChild(measureEl);

  const pages = [];

  try {
    const fits = () => measureEl.scrollHeight <= height + 1;

    for (const node of topNodes) {
      const clone = node.cloneNode(true);
      measureEl.appendChild(clone);

      if (fits()) {
        continue;
      }

      measureEl.removeChild(clone);

      if (clone.nodeType === Node.ELEMENT_NODE && (clone.tagName === 'UL' || clone.tagName === 'OL')) {
        splitListNode(clone, measureEl, height, pages);
        continue;
      }

      if (measureEl.childNodes.length > 0) {
        pages.push(measureEl.innerHTML);
        measureEl.innerHTML = '';
        measureEl.appendChild(clone);
        if (fits()) {
          continue;
        }
        measureEl.removeChild(clone);
      }

      if (clone.nodeType === Node.ELEMENT_NODE) {
        const leftover = splitLongBlock(clone, measureEl, height, pages);
        if (leftover && !isNodeVisuallyEmpty(leftover)) {
          measureEl.appendChild(leftover);
        }
      } else {
        const wrapper = document.createElement('p');
        wrapper.textContent = clone.textContent || '';
        const leftover = splitLongBlock(wrapper, measureEl, height, pages);
        if (leftover && !isNodeVisuallyEmpty(leftover)) {
          measureEl.appendChild(leftover);
        }
      }
    }

    if (measureEl.childNodes.length > 0 && !isNodeVisuallyEmpty(measureEl)) {
      pages.push(measureEl.innerHTML);
    }
  } finally {
    if (measureEl.parentNode) {
      measureEl.parentNode.removeChild(measureEl);
    }
  }

  return pages.length > 0 ? pages : [raw];
}
