const { withAppBuildGradle } = require("@expo/config-plugins");

module.exports = function withShortNativePaths(config) {
  return withAppBuildGradle(config, (mod) => {
    const marker = "// mykeep: short native build paths";
    if (!mod.modResults.contents.includes(marker)) {
      mod.modResults.contents += `
${marker}
def mykeepCxxRoot = System.getenv("MYKEEP_CXX_ROOT")
if (mykeepCxxRoot) {
  android {
    externalNativeBuild {
      cmake { buildStagingDirectory file(mykeepCxxRoot) }
    }
    defaultConfig {
      externalNativeBuild {
        cmake { arguments "-DCMAKE_OBJECT_PATH_MAX=240" }
      }
    }
  }
}
`;
    }
    return mod;
  });
};
