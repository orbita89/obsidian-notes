Смотри что мы можем сделать что бы оптимизировать запрос get допустим может разделить на множество запросов возможно лучше сделать несколько не больших запросов но что бы они работали как единое 

product category
Проблема: запрос долго выполняется. Но долго выполняется только когда делает count.
Мы должны показать все продукты по выбранному запросу скорей всего не получить разделить их на несколько не зависимых запросов потому что если разбить на несколько запросов адимн бандл все равно будет видеть тот который мы ему передадим и в любом случае нужно делать один запрос. Можно было разделить на сортировки и когда мы получаем связи с продуктом но так же нужен name id  который храниться в таблице product and product_retention.
Решение оптимизации
1.Возможно вместо join может лучше использовать другие инструмент такие как подзапрос или какие-то другие продвинутые инструменты для оптимизации.
2.В любом случаи мне не нужны sorting для 0 стора можно убрать к ним запрос
3.И наверное самое эффективное будет поменять логику для count так как он занимает больше всего времени. Count можно не искать по каждому полю нужно определить что именно мы ищем если если checked = yes and name = ray, то будем считать count только по этим полям может сделать мини билдер. Потому что сортировать по все полям крайне редко поэтому не надо делать лишние.
4 . И еще очень важно в retention возможно и не надо искать все продукты а передать только те которые checked = yes, другие просто не нужны так как их не будет в списке надо переделать так запрос что бы он искал только по checked = yes в таблице retention

Возможно еще что нибудь предумаеться но пока что только это вообще нужно очень сильно поменять запрос и код count.

И так же нужно сделать все лаконично и код должен быть на высшем уровне



SELECT COUNT(*)
FROM (
    SELECT
        CASE
            WHEN pcr.product_id IS NULL THEN 0
            ELSE 1
        END AS has_category,

        p.id,
        p.sku,
        paw.name,
        p.created_at,

        pcsr_100.sort AS sort_100,
        pcsr_101.sort AS sort_101,
        pcsr_200.sort AS sort_200

    FROM product p

    LEFT JOIN product_attribute_website paw
        ON p.id = paw.product_id
        AND paw.website_id = 1

    LEFT JOIN product_category_relation pcr
        ON p.id = pcr.product_id
        AND pcr.category_id = 3

    LEFT JOIN product_category_strategy_sorting_relation pcsr_100
        ON p.id = pcsr_100.product_id
        AND pcsr_100.category_id = 3
        AND pcsr_100.store_id = 1
        AND pcsr_100.strategy_id = 100

    LEFT JOIN product_category_strategy_sorting_relation pcsr_101
        ON p.id = pcsr_101.product_id
        AND pcsr_101.category_id = 3
        AND pcsr_101.store_id = 1
        AND pcsr_101.strategy_id = 101

    LEFT JOIN product_category_strategy_sorting_relation pcsr_200
        ON p.id = pcsr_200.product_id
        AND pcsr_200.category_id = 3
        AND pcsr_200.store_id = 1
        AND pcsr_200.strategy_id = 200
) AS subquery;

для count оптимизация 
**cheked**
 cheked = yes . То нам просто можно подсчитать сколько продуктов в таблице product_category_relation
 cheked= any.  В этом случаи на уже нужно таблица product но таблица product_category_relation уже не нужна так как нам нужны все прожукты которые есть в продуктах и нет. но очень важно понимать retation  нужны только значения только у которые есть в таблице product_category_relation по категори другие категории не нужны и получаеться лишние join не нужны
 cheked=no. Так же нужна таблица product только в данном случаи вообще не нужны join с таблице product_category_relation. Только в этом случаи нужны две таблицы что бы посчитать разницу и понять какие продукты нужно показать. Возможно найти лучше вариант как можно подсчитать разницу

Если мы не указываем 

SELECT COUNT(*)
FROM product_category_relation pcr
WHERE pcr.category_id = 5
  AND EXISTS (
      SELECT 1
      FROM product_attribute_website pw
      WHERE pw.product_id = pcr.product_id
        AND pw.website_id = 1
        AND MATCH(pw.name) AGAINST ('Ray' IN NATURAL LANGUAGE MODE)
  );
  
  вот еще один вариант
  
  SELECT
    COUNT(*)
FROM
    product_category_relation pcr
JOIN product_attribute_website pw ON
    pw.product_id = pcr.product_id AND pw.website_id = 1 AND pcr.category_id = 5 AND MATCH(pw.name) AGAINST('Ray' IN NATURAL LANGUAGE MODE);
    
    вот самый лучший вариант 
    SELECT COUNT(*)
FROM product p
WHERE EXISTS (
    SELECT 1
    FROM product_category_relation pcr
    WHERE pcr.product_id = p.id
      AND pcr.category_id = 5
)
AND EXISTS (
    SELECT 1
    FROM product_attribute_website pw
    WHERE pw.product_id = p.id
      AND pw.website_id = 1
      AND MATCH(pw.name)
          AGAINST ('Ray' IN NATURAL LANGUAGE MODE)
)
AND EXISTS (
    SELECT 1
    FROM product_category_strategy_sorting_relation pcsr
    WHERE pcsr.product_id = p.id
      AND pcsr.category_id = 5
      AND pcsr.store_id = 1
      AND pcsr.strategy_id = 100
      AND pcsr.sort > 3
      AND pcsr.sort < 10000
)
AND p.id > 3
AND p.id < 10000;

Что-то с сортировкам нужно делать так как не очень правильный порядок показывает я 


    private function buildCountQuery(Request $request, array &$filters): QueryBuilder  
    {  
        $categoryId = (int)$request->attributes->get('id');  
        $this->getCategoryOrThrow((string)$categoryId);  
  
        $storeId = $request->query->getInt('store', StoreEnum::Default->value);  
        $store = StoreEnum::tryFrom($storeId) ?? StoreEnum::Default;  
        $storeVal = $store->value;  
  
        $em = $this->getEntityManager();  
        $qb = $em->createQueryBuilder();  
  
        $hasProductFilters = isset($filters['id']) || isset($filters['sku']) || isset($filters['created_at']);  
  
        if (!$hasProductFilters && ($filters['checked'] ?? null) === 'yes') {  
            $qb->from(ProductCategoryRelation::class, 'pcr')  
                ->where('pcr.category = :categoryId');  
  
//            $this->applyCheckedExists($qb, $em, $filters['checked']);  
//            unset($filters['checked']);  
        } else {  
            $qb->from(Product::class, 'product');  
        }  
  
        $qb->setParameter('categoryId', $categoryId);  
  
        foreach ($filters as $filterName => $filterValue) {  
            $handled = match ($filterName) {  
                'checked' => $this->applyCheckedExists($qb, $em, $filterValue),  
                'id', 'sku', 'created_at' => $this->applyProductField($qb, $filterName, $filterValue),  
                'name' => $this->applyNameExists($qb, $em, $store->getWebsiteId()->value, (string)$filterValue),  
                'position_default' => $this->applySortingExists($qb, $em, $storeVal, StrategyEnum::PositionDefault->value, $filterValue, $filterName),  
                'position_variant' => $this->applySortingExists($qb, $em, $storeVal, StrategyEnum::PositionVariant->value, $filterValue, $filterName),  
                'featured' => $this->applySortingExists($qb, $em, $storeVal, StrategyEnum::Featured->value, $filterValue, $filterName),  
                default => false,  
            };  
  
            if ($handled) {  
                unset($filters[$filterName]);  
            }  
        }  
  
        return $qb;  
    }
    
    
        private function applyCheckedExists(QueryBuilder $qb, EntityManagerInterface $em, mixed $filterValue): bool  
    {  
//        $isCheckedYes = in_array($filterValue, ['1', 1, 'true', 'yes', true], true);  
        $isCheckedNo = in_array($filterValue, ['0', 0, 'false', 'no', false], true);  
  
        if ($isCheckedNo) {  
            $pcrSubQuery = $em->createQueryBuilder()  
                ->select('1')  
                ->from(ProductCategoryRelation::class, 'pcr_sub')  
                ->where('pcr_sub.product = product')  
                ->andWhere('pcr_sub.category = :categoryId');  
            $qb->andWhere($qb->expr()->not($qb->expr()->exists($pcrSubQuery->getDQL())));  
  
        }  
        return true;  
    }
    
    
    Сортировки нужно добавить 
    
    Добавить индексы в website and sorting
    
    (`store_id`, `category_id`, `strategy_id`, `sort`);
    -- Создаем идеальный индекс для фильтрации и быстрой сортировки CREATE INDEX `idx_store_cat_strat_sort` ON `product_category_strategy_sorting_relation` (`store_id`, `category_id`, `strategy_id`, `sort`);
    
    
    private function getEntityManager(): EntityManagerInterface  
{  
    $em = $this->registry->getManagerForClass(Product::class);  
    if (!$em instanceof EntityManagerInterface) {  
        throw new \RuntimeException('Entity manager is not instance of EntityManagerInterface');  
    }  
    return $em;  
}

Проблема. У нас нет связи продукта с категориями, и как бы по идее эти продукты не должы участовать в сортировки но почему-то эти продукты и в очень большом количестве 