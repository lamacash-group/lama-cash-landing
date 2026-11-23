import { toast } from "sonner";

export const NotificationService = {
  // Telegram Bot Stub
  async sendTelegramAlert(message: string) {
    console.log(`[Telegram Stub] Sending alert to bot: ${message}`);
    // In future: await fetch(process.env.TELEGRAM_BOT_URL, { ... })
  },

  // In-App Toast
  showInAppNotification(message: string, type: 'success' | 'error' | 'info' = 'info') {
    if (type === 'success') toast.success(message);
    else if (type === 'error') toast.error(message);
    else toast(message);
  }
};
