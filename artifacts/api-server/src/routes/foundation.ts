import { Router, type IRouter } from "express";
import { GetSessionResponse, GetSystemStatusResponse } from "@workspace/api-zod";
import { foundation, guestSession } from "../lib/foundation";
import { requireAuthentication, loadIdentity } from "../middlewares/authentication";
import { publicProfile } from "../services/identity";

const router: IRouter = Router();
router.get("/system", (_req, res) => {
  res.json(GetSystemStatusResponse.parse({ ...foundation, stages: [] }));
});
router.get("/auth/session", async (req, res): Promise<void> => {
  res.setHeader("Cache-Control", "no-store");
  const user = await loadIdentity(req, { refreshProfile: true });
  res.json(GetSessionResponse.parse(user
    ? { authenticated: true, configured: true, provider: "clerk", role: user.accountDomain ?? "consumer", message: "Angemeldet", user: publicProfile(user) }
    : guestSession));
});
router.use("/business", requireAuthentication);
router.use("/admin", requireAuthentication);
router.use("/admin", (req, res, next) => {
  if (!req.identity?.isPlatformAdmin) { res.status(403).json({ error: "Administratorzugriff erforderlich.", code: "FORBIDDEN" }); return; }
  next();
});
router.get("/admin/system", (_req, res) => {
  const { stages: _stages, ...status } = foundation;
  res.json(status);
});
export default router;
