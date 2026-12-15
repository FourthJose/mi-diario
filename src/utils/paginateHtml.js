/**
 * Divide HTML sanitizado en múltiples páginas que caben dentro de (width × height)
 * usando medición real del DOM fuera de pantalla, preservando etiquetas inline, listas
 * y cortando bloques o ítems palabra por palabra en el espacio restante de cada página.
 */

function collectTextBoundaries(rootNode) {
  const units = [];
  const doc = rootNode.ownerDocument;
  const walker = doc.createTreeWalker(rootNode, NodeFilter.SHOW_TEXT, null);
  let textNode;
  while ((textNode = walker.nextNode())) {
    const val = textNode.nodeValue || '';
    const regex = /\S+/g;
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
    range.setStart(containerEl, 0);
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

function appendBlockSplittingByWords(sourceEl, measureEl, maxHeight, pages) {
  let remaining = sourceEl.cloneNode(true);
  let safety = 0;

  while (remaining && !isNodeVisuallyEmpty(remaining) && safety < 300) {
    safety += 1;
    const testEl = remaining.cloneNode(true);
    measureEl.appendChild(testEl);
    if (measureEl.scrollHeight <= maxHeight + 1) {
      return;
    }
    measureEl.removeChild(testEl);

    const units = collectTextBoundaries(remaining);
    if (units.length === 0) {
      if (measureEl.childNodes.length > 0 && !isNodeVisuallyEmpty(measureEl)) {
        pages.push(measureEl.innerHTML);
        measureEl.innerHTML = '';
        continue;
      }
      pages.push(remaining.outerHTML);
      return;
    }

    let low = 0;
    let high = units.length - 1;
    let bestIdx = -1;

    while (low <= high) {
      const mid = Math.floor((low + high) / 2);
      const prefixEl = buildRangeSliceHtml(remaining, null, units[mid], 'prefix');
      measureEl.appendChild(prefixEl);
      const fitsPrefix = measureEl.scrollHeight <= maxHeight + 1;
      measureEl.removeChild(prefixEl);
      if (fitsPrefix) {
        bestIdx = mid;
        low = mid + 1;
      } else {
        high = mid - 1;
      }
    }

    if (bestIdx >= 0) {
      const fittedPrefix = buildRangeSliceHtml(remaining, null, units[bestIdx], 'prefix');
      if (!isNodeVisuallyEmpty(fittedPrefix)) {
        measureEl.appendChild(fittedPrefix);
      }
      if (!isNodeVisuallyEmpty(measureEl)) {
        pages.push(measureEl.innerHTML);
      }
      measureEl.innerHTML = '';

      if (bestIdx + 1 >= units.length) {
        return;
      }
      remaining = buildRangeSliceHtml(remaining, units[bestIdx + 1], null, 'suffix');
    } else if (measureEl.childNodes.length > 0 && !isNodeVisuallyEmpty(measureEl)) {
      pages.push(measureEl.innerHTML);
      measureEl.innerHTML = '';
    } else {
      const forcedPrefix = buildRangeSliceHtml(remaining, null, units[0], 'prefix');
      if (!isNodeVisuallyEmpty(forcedPrefix)) {
        pages.push(forcedPrefix.outerHTML);
      }
      measureEl.innerHTML = '';
      if (units.length <= 1) {
        return;
      }
      remaining = buildRangeSliceHtml(remaining, units[1], null, 'suffix');
    }
  }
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
  let currentListHasContinuation = false;
  if (!currentList || currentList.tagName !== listNode.tagName) {
    currentList = createListShell(nextStart);
    measureEl.appendChild(currentList);
  }

  for (const li of items) {
    let remainingLi = li.cloneNode(true);
    let isContinuation = false;
    let guard = 0;

    while (remainingLi && !isNodeVisuallyEmpty(remainingLi) && guard < 200) {
      guard += 1;
      const testLi = remainingLi.cloneNode(true);
      if (isContinuation) {
        testLi.style.listStyleType = 'none';
      } else if (isOrdered && currentListHasContinuation) {
        testLi.setAttribute('value', String(nextStart));
      }

      currentList.appendChild(testLi);
      if (measureEl.scrollHeight <= maxHeight + 1) {
        remainingLi = null;
        break;
      }
      currentList.removeChild(testLi);

      const liUnits = collectTextBoundaries(remainingLi);
      if (liUnits.length === 0) {
        if (!isNodeVisuallyEmpty(currentList) || measureEl.childNodes.length > 1) {
          if (isNodeVisuallyEmpty(currentList)) {
            measureEl.removeChild(currentList);
          }
          if (!isNodeVisuallyEmpty(measureEl)) {
            pages.push(measureEl.innerHTML);
          }
          measureEl.innerHTML = '';
          currentList = createListShell(isContinuation ? nextStart + 1 : nextStart);
          currentListHasContinuation = isContinuation;
          measureEl.appendChild(currentList);
          continue;
        }
        currentList.appendChild(testLi);
        pages.push(measureEl.innerHTML);
        measureEl.innerHTML = '';
        currentList = createListShell(nextStart + 1);
        currentListHasContinuation = false;
        measureEl.appendChild(currentList);
        remainingLi = null;
        break;
      }

      let low = 0;
      let high = liUnits.length - 1;
      let best = -1;

      while (low <= high) {
        const mid = Math.floor((low + high) / 2);
        const prefixLi = buildRangeSliceHtml(remainingLi, null, liUnits[mid], 'prefix');
        if (isContinuation) {
          prefixLi.style.listStyleType = 'none';
        } else if (isOrdered && currentListHasContinuation) {
          prefixLi.setAttribute('value', String(nextStart));
        }
        currentList.appendChild(prefixLi);
        const fitsPrefix = measureEl.scrollHeight <= maxHeight + 1;
        currentList.removeChild(prefixLi);
        if (fitsPrefix) {
          best = mid;
          low = mid + 1;
        } else {
          high = mid - 1;
        }
      }

      if (best >= 0) {
        const fittedPrefix = buildRangeSliceHtml(remainingLi, null, liUnits[best], 'prefix');
        if (isContinuation) {
          fittedPrefix.style.listStyleType = 'none';
        } else if (isOrdered && currentListHasContinuation) {
          fittedPrefix.setAttribute('value', String(nextStart));
        }
        if (!isNodeVisuallyEmpty(fittedPrefix)) {
          currentList.appendChild(fittedPrefix);
        } else if (isNodeVisuallyEmpty(currentList)) {
          measureEl.removeChild(currentList);
        }
        if (!isNodeVisuallyEmpty(measureEl)) {
          pages.push(measureEl.innerHTML);
        }
        measureEl.innerHTML = '';

        const hasMoreWords = best + 1 < liUnits.length;
        currentList = createListShell(nextStart + 1);
        measureEl.appendChild(currentList);

        if (!hasMoreWords) {
          currentListHasContinuation = false;
          remainingLi = null;
          break;
        }
        remainingLi = buildRangeSliceHtml(remainingLi, liUnits[best + 1], null, 'suffix');
        isContinuation = true;
        currentListHasContinuation = true;
      } else if (!isNodeVisuallyEmpty(currentList) || measureEl.childNodes.length > 1) {
        if (isNodeVisuallyEmpty(currentList)) {
          measureEl.removeChild(currentList);
        }
        if (!isNodeVisuallyEmpty(measureEl)) {
          pages.push(measureEl.innerHTML);
        }
        measureEl.innerHTML = '';
        currentList = createListShell(isContinuation ? nextStart + 1 : nextStart);
        currentListHasContinuation = isContinuation;
        measureEl.appendChild(currentList);
      } else {
        const forcedLi = buildRangeSliceHtml(remainingLi, null, liUnits[0], 'prefix');
        if (isContinuation) {
          forcedLi.style.listStyleType = 'none';
        }
        currentList.appendChild(forcedLi);
        pages.push(measureEl.innerHTML);
        measureEl.innerHTML = '';

        const hasMoreWords = liUnits.length > 1;
        currentList = createListShell(nextStart + 1);
        measureEl.appendChild(currentList);

        if (!hasMoreWords) {
          currentListHasContinuation = false;
          remainingLi = null;
          break;
        }
        remainingLi = buildRangeSliceHtml(remainingLi, liUnits[1], null, 'suffix');
        isContinuation = true;
        currentListHasContinuation = true;
      }
    }

    nextStart += 1;
  }

  if (currentList && currentList.parentNode === measureEl && isNodeVisuallyEmpty(currentList)) {
    measureEl.removeChild(currentList);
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
    for (const node of topNodes) {
      const clone = node.cloneNode(true);

      if (clone.nodeType === Node.ELEMENT_NODE && (clone.tagName === 'UL' || clone.tagName === 'OL')) {
        splitListNode(clone, measureEl, height, pages);
        continue;
      }

      if (clone.nodeType === Node.ELEMENT_NODE) {
        appendBlockSplittingByWords(clone, measureEl, height, pages);
      } else {
        const wrapper = document.createElement('p');
        wrapper.textContent = clone.textContent || '';
        appendBlockSplittingByWords(wrapper, measureEl, height, pages);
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
