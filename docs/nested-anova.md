# Nested one-way ANOVA comparisons

On a Nested table, choose Nested one-way ANOVA and select at least three
groups. Titer analyzes one mean per subcolumn and pools within-group
variation across the included groups.

Choose Bonferroni, Šídák, Holm–Šídák, Fisher's LSD, or false discovery rate
to compare all pairs, each group against a control, or a set of chosen
pairs. Corrections apply to that comparison family. Tukey uses all pairs.

The false discovery rate methods are Benjamini–Hochberg,
Benjamini–Krieger–Yekutieli (two-stage), and Benjamini–Yekutieli. The default
is two-stage with Q at 5%.

Through MCP, pass the same options to `titer_run_analysis` for
`nested-anova`. Set `comparisonScope` to `control` with a `control` group
name, or to `selected` with the group-pair keys in `compared`.
`titer_get_analysis_params` lists the available methods and fields.
