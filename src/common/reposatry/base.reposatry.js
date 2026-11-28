
const toAttributes = (select) => {
    if (!select || (Array.isArray(select) && !select.length)) return undefined;

    const tokens = (Array.isArray(select) ? select : String(select).split(/[\s,]+/))
        .filter(Boolean)
        .map((token) => (token === "_id" ? "id" : token === "-_id" ? "-id" : token));

    const exclude = tokens.filter((token) => token.startsWith("-")).map((token) => token.slice(1));
    const include = tokens.filter((token) => !token.startsWith("-"));

    if (include.length) {
        return include.includes("id") || exclude.includes("id") ? include : ["id", ...include];
    }

    return { exclude };
};

const toValues = (update = {}) => {
    const { $set, ...rest } = update || {};
    return Object.fromEntries(
        Object.entries({ ...rest, ...$set }).filter(([key]) => !key.startsWith("$"))
    );
};

const applyUpdate = async ({ doc, update, options = {} }) => {
    if (!doc) return null;

    const before = options.new === false ? doc.get({ plain: true }) : null;

    doc.set(toValues(update));
    await doc.save();

    return before ? doc.constructor.build(before, { isNewRecord: false }) : doc;
};

export const findOne = async ({
    model,
    filter = {},
    options = {},
} = {}) => {
    return await model.findOne({
        where: filter,
        attributes: toAttributes(options.select),
        ...(options.populate && { include: options.populate }),
        ...(options.lean && { raw: true }),
    });
};

export const findById = async ({
    id,
    model,
    options = {},
} = {}) => {
    return await model.findByPk(id, {
        attributes: toAttributes(options.select),
        ...(options.populate && { include: options.populate }),
        ...(options.lean && { raw: true }),
    });
};

export const create = async ({
    model,
    data = [{}],
    options = { validateBeforeSave: true },
} = {}) => {
    const { validateBeforeSave = true, ...rest } = options;

    if (Array.isArray(data)) {
        return await model.bulkCreate(data, { validate: validateBeforeSave, ...rest });
    }

    return await model.create(data, { validate: validateBeforeSave, ...rest });
};

export const createOne = async ({
    model,
    data
} = {}) => {


    return await model.create(data);
};

export const find = async ({
    filter = {},
    options = {},
    select = "",
    model,
} = {}) => {
    return await model.findAll({
        where: filter,
        attributes: toAttributes(select),
        ...(options.populate && { include: options.populate }),
        ...(options.skip && { offset: options.skip }),
        ...(options.limit && { limit: options.limit }),
        ...(options.lean && { raw: true }),
    });
};

export const insertMany = async ({
    data,
    model,
} = {}) => {
    return await model.bulkCreate(data, { validate: true });
};

export const updateOne = async ({
    filter,
    update,
    options,
    model,
} = {}) => {
    const doc = await model.findOne({ where: filter || {} });

    if (!doc) {
        if (options?.upsert) {
            await model.create({ ...(filter || {}), ...toValues(update) });
            return { acknowledged: true, matchedCount: 0, modifiedCount: 0, upsertedCount: 1 };
        }
        return { acknowledged: true, matchedCount: 0, modifiedCount: 0, upsertedCount: 0 };
    }

    doc.set(toValues(update));
    const modified = doc.changed() ? 1 : 0;
    await doc.save();

    return { acknowledged: true, matchedCount: 1, modifiedCount: modified, upsertedCount: 0 };
};

export const findOneAndUpdate = async ({
    filter,
    update,
    options,
    model,
} = {}) => {
    const doc = await model.findOne({ where: filter || {} });

    if (!doc && options?.upsert) {
        return await model.create({ ...(filter || {}), ...toValues(update) });
    }

    return await applyUpdate({ doc, update, options });
};

export const findByIdAndUpdate = async ({
    id,
    update,
    options = { new: true },
    model,
} = {}) => {
    const doc = await model.findByPk(id);

    return await applyUpdate({ doc, update, options });
};

export const deleteOne = async ({
    filter,
    model,
} = {}) => {
    const doc = await model.findOne({ where: filter || {} });

    if (!doc) return { acknowledged: true, deletedCount: 0 };

    await doc.destroy();
    return { acknowledged: true, deletedCount: 1 };
};

export const deleteMany = async ({
    filter,
    model,
} = {}) => {
    const deletedCount = await model.destroy({ where: filter || {} });

    return { acknowledged: true, deletedCount };
};

export const findOneAndDelete = async ({
    filter,
    model,
} = {}) => {
    const doc = await model.findOne({ where: filter || {} });

    if (doc) await doc.destroy();

    return doc;
};
