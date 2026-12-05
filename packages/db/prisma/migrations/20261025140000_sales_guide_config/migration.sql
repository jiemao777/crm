CREATE TABLE "salesGuideConfig" (
  "id" TEXT PRIMARY KEY NOT NULL,
  "flows" JSONB NOT NULL,
  "version" INTEGER NOT NULL DEFAULT 0,
  "updatedAt" TIMESTAMP(3) NOT NULL
);
UPDATE "salesGuideItem" i SET "links" = COALESCE((
 SELECT jsonb_agg(link || jsonb_build_object('flowId','standard','stageId','standard-stage-' || s.idx,'stepId','standard-step-' || s.idx || '-' || p.idx))
 FROM jsonb_array_elements(i."links") link
 JOIN (VALUES (0,'询盘'),(1,'报价'),(2,'样品'),(3,'订单'),(4,'赢单'),(5,'输单')) s(idx,name) ON link->>'stage'=s.name
 JOIN (VALUES
 (0,0,'初步介绍'),(0,1,'产品信息'),(0,2,'确认需求'),(0,3,'获取信任'),
 (1,0,'初步报价'),(1,1,'价格谈判'),(1,2,'报价确认'),(1,3,'包装沟通'),(1,4,'精准报价'),(1,5,'服务介绍'),(1,6,'物流及货期'),(1,7,'付款沟通'),
 (2,0,'样品单'),(2,1,'开模或打样'),(2,2,'寄样'),(2,3,'样品到货'),
 (3,0,'PI单'),(3,1,'签订合同'),(3,2,'定金'),(3,3,'发货'),(3,4,'尾款'),(3,5,'收货'),(3,6,'交易完成'),
 (4,0,'交易回访'),(4,1,'产品推荐'),(4,2,'市场信息'),(4,3,'节日活动'),
 (5,0,'获取原因'),(5,1,'最后印象'),(5,2,'再次激活')) p(stage,idx,name) ON p.stage=s.idx AND link->>'step'=p.name
), '[]'::jsonb);
