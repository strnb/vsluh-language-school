// мелкие общие штуки для уведомлений и пагинации

// показываю всплывающее уведомление, оно само исчезнет через 5 секунд
export function showNotification(message, type = 'success') {
    const container = document.getElementById('notifications');
    if (!container) {
        return;
    }
    const allowed = ['success', 'danger', 'warning', 'info'];
    const variant = allowed.includes(type) ? type : 'info';

    const alert = document.createElement('div');
    alert.className = `alert alert-${variant} alert-dismissible fade show`;
    alert.setAttribute('role', 'alert');

    const text = document.createElement('span');
    text.textContent = message;
    alert.append(text);

    // крестик, если хочется закрыть сразу
    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'btn-close';
    close.setAttribute('data-bs-dismiss', 'alert');
    close.setAttribute('aria-label', 'Закрыть уведомление');
    alert.append(close);

    container.append(alert);
    const instance = bootstrap.Alert.getOrCreateInstance(alert);
    const timer = window.setTimeout(() => instance.close(), 5000);
    alert.addEventListener('closed.bs.alert', () => {
        window.clearTimeout(timer);
        alert.remove();
    }, { once: true });
}

// рисую кнопки пагинации, если страниц больше одной
export function renderPagination(container, totalPages, currentPage) {
    container.replaceChildren();
    if (totalPages <= 1) {
        container.hidden = true;
        return;
    }

    container.hidden = false;
    const list = document.createElement('ul');
    list.className = 'pagination mb-0';

    // делаю одну кнопку для страницы
    const addPage = (label, page, options = {}) => {
        const { active = false, disabled = false, ariaLabel = '' } = options;
        const item = document.createElement('li');
        item.className = 'page-item';
        if (active) {
            item.classList.add('active');
        }
        if (disabled) {
            item.classList.add('disabled');
        }

        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'page-link';
        button.textContent = label;
        button.disabled = disabled;
        if (ariaLabel) {
            button.setAttribute('aria-label', ariaLabel);
        }
        if (active) {
            button.setAttribute('aria-current', 'page');
        }
        if (!active && !disabled) {
            button.dataset.page = String(page);
        }
        item.append(button);
        list.append(item);
    };

    addPage('Назад', currentPage - 1, {
        disabled: currentPage === 1,
        ariaLabel: 'Предыдущая страница',
    });
    for (let page = 1; page <= totalPages; page += 1) {
        addPage(String(page), page, {
            active: page === currentPage,
            ariaLabel: `Страница ${page}`,
        });
    }
    addPage('Вперёд', currentPage + 1, {
        disabled: currentPage === totalPages,
        ariaLabel: 'Следующая страница',
    });
    container.append(list);
}
