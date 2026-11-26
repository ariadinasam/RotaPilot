import { Router, type IRouter } from "express";
import healthRouter from "./health";
import profileRouter from "./profile";
import packagesRouter from "./packages";
import routesRouter from "./routes";
import financeRouter from "./finance";
import reportsRouter from "./reports";
import demoRouter from "./demo";

const router: IRouter = Router();

router.use(healthRouter);
router.use(profileRouter);
router.use(packagesRouter);
router.use(routesRouter);
router.use(financeRouter);
router.use(reportsRouter);
router.use(demoRouter);

export default router;
