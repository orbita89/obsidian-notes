Режим гидрации в Doctrine. **(hydration mode)**.  hydration - это процесс когда мы решаем во что преобразовать sql результат. **Какие есть варианты**:
1. HYDRATE_SINGLE_SCALAR -  ожидает одно значения без вложеностей, может быть любым null, int ... отличаеться от  getSingleScalarResult - если ничего не найдет будет ошибка  NoResultException.
2. HYDRATE_OBJECT - это дефолтный режим. Возвращает **Entity objects**.
3. HYDRATE_ARRAY - возвращает массив вместо entity. Используеться когда (нужен быстрый readonly response, API response, export)
4. HYDRATE_SCALAR - возращает массив скалярных значений.
5. HYDRATE_SIMPLEOBJECT - Похож на object hydration, но легче Не создаёт proxy, lifecycle и identity map.
6. HYDRATE_SCALAR_COLUMN -  Очень полезный режим. Возвращает **одну колонку как flat array**. Ввиде одномерного массива [1,2]

**LockMode** - Разные моды транкзации. Самая строгая блокировка (`SELECT FOR UPDATE`). ждут пока транкзация закончить. 