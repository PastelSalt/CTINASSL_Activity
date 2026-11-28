const router = require('express').Router();
const User = require('../model/userModel');

// Create a new user
router.post('/', async (req, res) => {
    try {
        const { email, name, password, accountType } = req.body || {};

        const missing = [];
        if (!email) missing.push('email');
        if (!name) missing.push('name');
        if (!password) missing.push('password');
        if (!accountType) missing.push('accountType');
        if (missing.length > 0) {
            return res.status(400).json({
                message: 'Missing required fields',
                missing
            });
        }

        if (!['customer', 'admin'].includes(accountType)) {
            return res.status(400).json({
                message: 'Invalid account type',
                validTypes: ['customer', 'admin']
            });
        }

        const existingUser = await User.findOne({ email: email });
        if (existingUser) {
            return res.status(409).json({ message: 'User with this email already exists', success: false });
        }

        const newUser = new User({ email, name, password, accountType });

        await newUser.save();
        return res.status(201).json({ message: 'User created successfully', user: newUser });
    } catch (error) {
        res.status(500).json({ message: 'Error creating user', error });
    }
});

module.exports = router;
