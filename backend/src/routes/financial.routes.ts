import personal from './personal.routes';
import dataTools from './dataTools.routes';
import { advancedReport } from '../controllers/advancedReportController';
import { timeline } from '../controllers/timelineController';
import { budgetOverview, copyBudget, transferBudget } from '../controllers/budgetController';
import { listRecurrences, pauseRecurrence, prepareRecurrences } from '../controllers/recurrenceController';
import { listTransfers, writeTransfer, deleteTransfer } from '../controllers/transferController';
import { Router } from 'express';
import { FinancialController } from '../controllers/financialController';
import { authMiddleware, AuthRequest } from '../middleware/auth.middleware';

const router = Router();
const controller = new FinancialController();
const resources = ['cards', 'accounts', 'categories', 'budgets', 'goals'] as const;

router.use(authMiddleware);
router.use('/tools', dataTools);
router.get('/personal',prepareRecurrences);
router.use('/personal',personal);
router.get(['/reports/monthly', '/cards', '/cards/:id/bill', '/accounts', '/recurrences'], prepareRecurrences);
router.get('/reports/advanced', advancedReport);
router.get('/timeline', timeline);
router.get('/budgets/overview', budgetOverview);
router.post('/budgets/copy', copyBudget);
router.post('/budgets/transfer', transferBudget);
router.get('/recurrences', listRecurrences);
router.patch('/recurrences/:id', pauseRecurrence);

for (const resource of resources) {
  router.get(`/${resource}`, (req, res) => controller.list(resource, req as AuthRequest, res));
  router.post(`/${resource}`, (req, res) => controller.create(resource, req as AuthRequest, res));
  router.patch(`/${resource}/:id`, (req, res) => controller.update(resource, req as AuthRequest, res));
  router.delete(`/${resource}/:id`, (req, res) => controller.remove(resource, req as AuthRequest, res));
}

router.get('/transfers', (req, res) => listTransfers(req as AuthRequest, res));
router.post('/transfers', (req, res) => writeTransfer(req as AuthRequest, res));
router.put('/transfers/:id', (req, res) => writeTransfer(req as AuthRequest, res));
router.delete('/transfers/:id', (req, res) => deleteTransfer(req as AuthRequest, res));

router.get('/cards/:id/bill', (req, res) => controller.cardBill(req as AuthRequest, res));
router.post('/cards/:id/pay', prepareRecurrences, (req, res) => controller.payCardBill(req as AuthRequest, res));

router.get('/goals/:id/movements', (req, res) => controller.goalHistory(req as AuthRequest, res));
router.post('/goals/:id/withdrawals', (req, res) => controller.withdrawFromGoal(req as AuthRequest, res));
router.post('/goals/:id/contributions', (req, res) => controller.contributeToGoal(req as AuthRequest, res));

router.get('/reports/monthly', (req, res) => controller.report(req as AuthRequest, res));

export default router;
