A copy of Community Cloud's labs SDK (`sdk/labs-js/src` in the Community Cloud repository, commit `d397637`), kept here until the SDK is published. Then this folder is replaced by `@community-cloud/labs/browser`.

The page uses `browser.ts` only; the other files are here for its types. Only one thing differs from the original: relative imports have no file extension, as this app's bundler setup expects. To update the copy, copy the files again and change the imports the same way.
