import { Router } from 'express'
import PCloudApi from '../clouds/cloud.pcloud'
import CloudController from '../controllers/CloudController'
import { authChecker } from '../middleware/auth.checker'

const controller = new CloudController(new PCloudApi())
const router = Router()

router.get('/pcloud/authorize', authChecker, controller.authorize)
router.get('/pcloud/callback', controller.callback)

export default router
