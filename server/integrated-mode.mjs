// The integrated product is ADTIS 2.0, not the legacy single-admin API or static review.
export function configureIntegratedMode(env = process.env) {
  env.AUTH_MODE = "admin";
  env.ADTIS_V2_ENABLED = "true";
  env.DEMO_MODE = "false";
}
