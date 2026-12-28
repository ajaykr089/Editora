---
'@editora/workflow': patch
'@editora/react-native-workflow': patch
---

The run view no longer marks a line as taken when the run went another way to the same step, such as "No" after "Yes, then approve". A run now says which lines it took in `edges`.
