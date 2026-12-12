---
"@gram-lang/kitchen": patch
---

**Kitchen**: The recipe's `cookware` list now names each piece of cookware once, however many steps use it, so the cookware list of the rendered recipe no longer repeats `pan` for every mention. A merged entry keeps the largest count (`#bowl{2}` then `#bowl{3}` gives three bowls) and stays optional only when every mention is. A section's own `cookware` still lists every mention.
