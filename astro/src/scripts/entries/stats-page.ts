import "./common-page";
import "../modules/stats-headline";
import "../modules/stats-theme-embeds";
import "../modules/stats-utils";
import "../modules/goodreads-image-fallback";
import "../modules/goodreads-loader";
import { whenNear } from "../modules/near-view";

// The widgets: their code (and the stats snapshots they share) is fetched, and they draw, as
// they near the screen, so none of it is in the page's first script.
whenNear("[data-wakatime-widget]", () => {
  void import("../modules/wakatime-charts").then(({ mountWakatimeCharts }) => {
    mountWakatimeCharts();
  });
});
whenNear("[data-github-commits-widget]", () => {
  void import("../modules/github-commits").then(({ mountGithubCommits }) => {
    mountGithubCommits();
  });
});
whenNear("[data-github-profile-widget]", () => {
  void import("../modules/github-profile").then(({ mountGithubProfile }) => {
    mountGithubProfile();
  });
});
whenNear("[data-leetcode-widget]", () => {
  void import("../modules/leetcode-stats").then(({ mountLeetcodeStats }) => {
    mountLeetcodeStats();
  });
});
