import { DataTypes } from "sequelize";
import { sequelize } from "../connection.db.js";
import { uuidPk } from "./helpers.js";

export const chatconversationmodel = sequelize.define(
    "chatConversation",
    {
        id: uuidPk(),
        userId: { type: DataTypes.UUID, allowNull: false },
        status: { type: DataTypes.STRING(10), allowNull: false, defaultValue: "active", validate: { isIn: [["active", "closed"]] } },
        language: { type: DataTypes.STRING(2), allowNull: false, defaultValue: "ar" },
        state: { type: DataTypes.JSONB, allowNull: false, defaultValue: {} },
        lastMessageAt: { type: DataTypes.DATE }
    },
    { tableName: "chat_conversations", timestamps: true, indexes: [{ fields: ["userId", "lastMessageAt"] }] }
);

export const chatmessagemodel = sequelize.define(
    "chatMessage",
    {
        id: uuidPk(),
        conversationId: { type: DataTypes.UUID, allowNull: false },
        sender: { type: DataTypes.STRING(4), allowNull: false, validate: { isIn: [["user", "bot"]] } },
        text: { type: DataTypes.TEXT, allowNull: false },
        intent: { type: DataTypes.STRING(30) },
        data: { type: DataTypes.JSONB },
        bookingId: { type: DataTypes.UUID }
    },
    { tableName: "chat_messages", timestamps: true, updatedAt: false, indexes: [{ fields: ["conversationId", "createdAt"] }] }
);

export const chatfeedbackmodel = sequelize.define(
    "chatFeedback",
    {
        id: uuidPk(),
        conversationId: { type: DataTypes.UUID, allowNull: false },
        messageId: { type: DataTypes.UUID },
        userId: { type: DataTypes.UUID, allowNull: false },
        rating: { type: DataTypes.INTEGER, allowNull: false, validate: { min: 1, max: 5 } },
        comment: { type: DataTypes.TEXT, validate: { len: [0, 1000] } }
    },
    { tableName: "chat_feedback", timestamps: true, updatedAt: false }
);
