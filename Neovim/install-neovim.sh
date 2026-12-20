#!/usr/bin/env bash
# Установка свежего Neovim + LazyVim (Ubuntu, без sudo для nvim)
set -e
# 1. Neovim (последний релиз) в ~/.local
cd ~/.local
curl -fsSLO https://github.com/neovim/neovim/releases/latest/download/nvim-linux-x86_64.tar.gz
rm -rf nvim-linux-x86_64 && tar xzf nvim-linux-x86_64.tar.gz && rm nvim-linux-x86_64.tar.gz
mkdir -p ~/.local/bin && ln -sf ~/.local/nvim-linux-x86_64/bin/nvim ~/.local/bin/nvim
grep -q 'HOME/.local/bin' ~/.zshrc || echo 'export PATH="$HOME/.local/bin:$PATH"' >> ~/.zshrc
~/.local/bin/nvim --version | head -1
# 2. Бэкап старого конфига
[ -d ~/.config/nvim ] && mv ~/.config/nvim ~/.config/nvim.bak.$(date +%s)
# 3. LazyVim starter
git clone https://github.com/LazyVim/starter ~/.config/nvim
rm -rf ~/.config/nvim/.git
# 4. Установка плагинов
~/.local/bin/nvim --headless "+Lazy! sync" +qa
echo "Готово. Доп. утилиты (нужен sudo): sudo apt install -y ripgrep fd-find xclip"
