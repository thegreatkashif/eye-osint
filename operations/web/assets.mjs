import { cpSync, mkdirSync } from "node:fs";
mkdirSync("public/cesium", { recursive: true });
for (const item of ["Assets", "Widgets", "Workers", "ThirdParty", "Cesium.js"])
  cpSync("node_modules/cesium/Build/Cesium/" + item, "public/cesium/" + item, {
    recursive: true,
  });
