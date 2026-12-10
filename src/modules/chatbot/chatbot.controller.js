import { asyncHandler } from '../../utils/asyncHandler.js';
import { sendSuccess } from '../../utils/response.js';
import * as chatbotService from './chatbot.service.js';

export const customerChat = asyncHandler(async (req, res) => {
  const data = await chatbotService.handleCustomerChat(req.body, req.user);
  return sendSuccess(res, {
    status: 200,
    message: 'OK',
    data,
  });
});

export const ownerChat = asyncHandler(async (req, res) => {
  const data = await chatbotService.handleOwnerChat(req.body, req.user);
  return sendSuccess(res, {
    status: 200,
    message: 'OK',
    data,
  });
});

export const listChatbotLogs = asyncHandler(async (req, res) => {
  const { items, meta } = await chatbotService.listChatbotLogs(req.query);
  return sendSuccess(res, {
    status: 200,
    message: 'Berhasil',
    data: items,
    meta,
  });
});
