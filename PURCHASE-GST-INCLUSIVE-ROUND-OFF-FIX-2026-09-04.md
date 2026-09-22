Purchase GST-inclusive calculation fix — 2026-09-04

Purchase Rate/subtotal is treated as GST-inclusive. Discounts reduce the inclusive purchase value; GST is extracted from the discounted inclusive amount rather than added again. Final total is rounded to the nearest rupee and the round-off adjustment is displayed. Purchase order output shows individual/subtotal discounts, GST included, round off, grand total, paid and balance.

Example: ₹17,600 subtotal − 10% discount ₹1,760 = ₹15,840 final payable. At 12% GST-inclusive, GST component is ₹1,697.14; it is not added again.
