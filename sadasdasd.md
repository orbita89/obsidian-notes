_(Если система выдаст ошибку, что команда не найдена, используйте `__NV_PRIME_RENDER_OFFLOAD=1 __GLX_VENDOR_LIBRARY_NAME=nvidia brave-browser`)._

**Что должно измениться после такого запуска:**

- **В мониторинге `nvtop`:** Процесс `brave` перейдет из нижней секции Intel (Device 1) в верхнюю секцию NVIDIA GTX 1650 (Device 0). Вы увидите, что потребление VRAM (собственной памяти NVIDIA) увеличилось.
    
- **В оперативной памяти (ОЗУ):** Графические буферы, текстуры сайтов и кэш отрисовки переедут из вашей системной оперативной памяти в выделенную видеопамять NVIDIA (которой у вас свободно почти 4 ГБ). Это напрямую освободит часть ОЗУ.
    
- **В самом браузере:** Если вы введете в адресную строку `brave://gpu`, в разделе _Driver Information_ в строке `GL_RENDERER` вместо _Mesa Intel(R) Iris(R) Xe_ будет значиться ваша видеокарта _NVIDIA_.
    
- **Производительность:** Снизится нагрузка на системную шину памяти, что должно уменьшить или полностью убрать лаги интерфейса при большом количестве открытых вкладок или просмотре видео.


brave --enable-features=Vulkan --use-vulkan=swiftshader


brave-browser --enable-features=Vulkan --use-vulkan=swiftshader
Окно или вкладка откроются в текущем сеансе браузера.


brave-browser --enable-features=Vulkan --use-vulkan=swiftshader
Окно или вкладка откроются в текущем сеансе браузера.


__NV_PRIME_RENDER_OFFLOAD=1 __GLX_VENDOR_LIBRARY_NAME=nvidia brave-browser --ozone-platform=x11